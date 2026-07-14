# Passkey-Only Authentication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace email/password authentication with one discoverable passkey per account while preserving the existing Postgres session and authorization model.

**Architecture:** SimpleWebAuthn generates and verifies WebAuthn ceremonies. Short-lived, single-use challenges are paired with a hashed HTTP-only ceremony cookie, and successful verification issues the existing server-side session. Users retain only opaque UUID identity, display name, role, and timestamps; one credential row per user is enforced in Postgres.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5.9, Postgres, Zod 4, Vitest, Playwright CDP virtual authenticators, `@simplewebauthn/server` 13.3.2, `@simplewebauthn/browser` 13.3.0.

## Global Constraints

- Exactly one discoverable passkey credential per account.
- No email, password, username, magic-link, social-login, or recovery-code fallback.
- No self-service recovery, passkey replacement, passkey deletion, or account administration UI.
- Registration and authentication require user verification.
- Production requires an explicit HTTPS origin and stable relying-party ID.
- Existing user rows and dependent private data are intentionally discarded by migration `0004`.
- Existing 30-day Postgres sessions, roles, guards, and safe `returnTo` handling remain in use.
- Every production behavior is introduced through a failing test first.

---

### Task 1: Passkey Schema, Dependencies, and Reduced User Type

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/lib/db/migrations/0004_passkey_only_authentication.sql`
- Modify: `scripts/lib/migrations.test.mjs`
- Modify: `src/lib/db/types.ts`
- Modify: `src/lib/db/queries.ts`
- Modify: `src/lib/db/queries.test.ts`
- Modify: `src/lib/db/queries.integration.test.ts`

**Interfaces:**
- Produces: `PasskeyCredentialRecord`, `WebAuthnChallengeRecord`, `createPasskeyUser`, `findPasskeyCredential`, `updatePasskeyCredential`, `storeWebAuthnChallenge`, and `consumeWebAuthnChallenge`.
- Preserves: `PublicUser` as the user shape consumed by sessions, pages, actions, and authorization.

- [ ] **Step 1: Add failing migration and reduced-user tests**

Assert that `0004_passkey_only_authentication.sql` deletes users, drops `email` and `password_hash`, creates both passkey tables, enforces `unique (user_id)`, and indexes challenge expiry. Update query tests so `mapUser` returns no credential secrets and a transactional account insert writes one user plus one credential.

```ts
expect(user).toEqual({
  id: "user_1",
  name: "Maya Chen",
  role: "member",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
});

await createPasskeyUser({
  id: "00000000-0000-4000-8000-000000000001",
  name: "Maya Chen",
  credential: {
    id: "credential-id",
    publicKey: new Uint8Array([1, 2, 3]),
    counter: 0,
    transports: ["internal"],
    deviceType: "multiDevice",
    backedUp: true,
  },
});
expect(db.calls.map((call) => call.query)).toEqual([
  expect.stringContaining("insert into users"),
  expect.stringContaining("insert into passkey_credentials"),
]);
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `npm test -- scripts/lib/migrations.test.mjs src/lib/db/queries.test.ts`

Expected: FAIL because migration `0004` and passkey query interfaces do not exist.

- [ ] **Step 3: Install SimpleWebAuthn and create the migration**

Run: `npm install @simplewebauthn/server@13.3.2 @simplewebauthn/browser@13.3.0 && npm uninstall bcryptjs`

Create SQL with this shape:

```sql
delete from users;

alter table users
  drop column email,
  drop column password_hash;

create table passkey_credentials (
  credential_id text primary key,
  user_id uuid not null unique references users(id) on delete cascade,
  public_key bytea not null,
  counter bigint not null default 0 check (counter >= 0),
  transports text[] not null default '{}',
  device_type text not null check (device_type in ('singleDevice', 'multiDevice')),
  backed_up boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table webauthn_challenges (
  token_hash text primary key,
  challenge text not null,
  ceremony text not null check (ceremony in ('registration', 'authentication')),
  pending_user_id uuid,
  pending_name text,
  return_to text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (
    (ceremony = 'registration' and pending_user_id is not null and pending_name is not null)
    or (ceremony = 'authentication' and pending_user_id is null and pending_name is null)
  )
);

create index webauthn_challenges_expires_idx on webauthn_challenges (expires_at);
```

- [ ] **Step 4: Implement reduced types and persistence helpers**

Use these exported shapes:

```ts
export type UserRecord = {
  id: string;
  name: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
};
export type PublicUser = UserRecord;

export type PasskeyCredentialRecord = {
  id: string;
  userId: string;
  publicKey: Uint8Array;
  counter: number;
  transports: AuthenticatorTransportFuture[];
  deviceType: CredentialDeviceType;
  backedUp: boolean;
};
```

`createPasskeyUser` must use `sql.begin`, insert the supplied UUID/name with role `member`, insert exactly one credential, and return the mapped user. `consumeWebAuthnChallenge` must use `delete ... where token_hash = ... and ceremony = ... and expires_at > now() returning *` so concurrent replay gets at most one row.

- [ ] **Step 5: Update integration fixtures to the reduced user schema**

Change integration inserts to:

```sql
insert into users (id, name, role)
values (${actorId}, ${actor.name}, 'member')
```

Remove `email` from every `PublicUser` fixture under `src/`.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run: `npm test -- scripts/lib/migrations.test.mjs src/lib/db/queries.test.ts src/lib/db/queries.integration.test.ts`

Expected: PASS, with the database integration suite skipped unless explicitly enabled.

- [ ] **Step 7: Commit the schema slice**

```bash
git add package.json package-lock.json src/lib/db/migrations/0004_passkey_only_authentication.sql scripts/lib/migrations.test.mjs src/lib/db/types.ts src/lib/db/queries.ts src/lib/db/queries.test.ts src/lib/db/queries.integration.test.ts src
git commit -m "feat: add passkey credential persistence"
```

### Task 2: WebAuthn Configuration, Validation, and Challenge Cookies

**Files:**
- Create: `src/lib/passkey-config.ts`
- Create: `src/lib/passkey-config.test.ts`
- Create: `src/lib/passkey-auth.ts`
- Create: `src/lib/passkey-auth.test.ts`
- Modify: `src/lib/auth-validation.ts`
- Modify: `src/lib/auth-validation.test.ts`

**Interfaces:**
- Produces: `getPasskeyConfig(): { rpName: string; rpID: string; origin: string }`.
- Produces: `registrationRequestSchema`, `authenticationRequestSchema`, `authRateLimitKey`, `createCeremony`, and `consumeCeremony`.
- Consumes: challenge persistence helpers from Task 1.

- [ ] **Step 1: Write failing configuration, validation, and cookie-token tests**

```ts
it("fails closed when production WebAuthn configuration is incomplete", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("WEBAUTHN_RP_ID", "");
  expect(() => getPasskeyConfig()).toThrow("Passkey configuration is incomplete");
});

it("normalizes a registration request without accepting identity fields", () => {
  expect(registrationRequestSchema.parse({ name: "  Maya Chen  ", returnTo: "//evil.test" }))
    .toEqual({ name: "Maya Chen", returnTo: "/dashboard" });
});

it("hashes the address-only rate-limit key", () => {
  const key = authRateLimitKey("registration", "203.0.113.10");
  expect(key).toMatch(/^auth:registration:address:/);
  expect(key).not.toContain("203.0.113.10");
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `npm test -- src/lib/passkey-config.test.ts src/lib/passkey-auth.test.ts src/lib/auth-validation.test.ts`

Expected: FAIL because the passkey modules and schemas do not exist.

- [ ] **Step 3: Implement strict configuration**

Use `WEBAUTHN_RP_NAME`, `WEBAUTHN_RP_ID`, and `WEBAUTHN_ORIGIN`. Development defaults are `IS Jobs`, `localhost`, and `NEXT_PUBLIC_APP_URL || http://localhost:3000`. Production accepts only `https:` origins, requires all three values, and verifies that the origin hostname equals the RP ID or is its subdomain.

- [ ] **Step 4: Implement request schemas and ceremony handling**

Use a five-minute expiry and cookie name `isjobs_webauthn`. `createCeremony` generates 32 random bytes, stores only `sha256(token)`, and sets:

```ts
{
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/api/auth/passkey",
  maxAge: 300,
}
```

`consumeCeremony` reads and deletes the cookie, hashes its token, and calls the atomic database consume helper for the required ceremony type. Missing, expired, or consumed challenges throw `PasskeyAuthError("This passkey request expired. Please try again.", 400)`.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `npm test -- src/lib/passkey-config.test.ts src/lib/passkey-auth.test.ts src/lib/auth-validation.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit the ceremony foundation**

```bash
git add src/lib/passkey-config.ts src/lib/passkey-config.test.ts src/lib/passkey-auth.ts src/lib/passkey-auth.test.ts src/lib/auth-validation.ts src/lib/auth-validation.test.ts
git commit -m "feat: add passkey ceremony foundation"
```

### Task 3: Passkey Registration API

**Files:**
- Create: `src/app/api/auth/passkey/register/options/route.ts`
- Create: `src/app/api/auth/passkey/register/options/route.test.ts`
- Create: `src/app/api/auth/passkey/register/verify/route.ts`
- Create: `src/app/api/auth/passkey/register/verify/route.test.ts`
- Modify: `src/lib/passkey-auth.ts`
- Modify: `src/lib/passkey-auth.test.ts`
- Modify: `src/lib/auth.ts`
- Modify: `src/lib/auth.test.ts`

**Interfaces:**
- Produces: `beginPasskeyRegistration(input, clientAddress)` returning `PublicKeyCredentialCreationOptionsJSON`.
- Produces: `finishPasskeyRegistration(response)` returning `{ redirectTo: string; user: PublicUser }`.
- Produces: exported `issueSession(userId: string): Promise<void>` from the existing session module.

- [ ] **Step 1: Write failing registration ceremony tests**

Mock only SimpleWebAuthn's protocol boundary and assert real orchestration:

```ts
expect(generateRegistrationOptions).toHaveBeenCalledWith(expect.objectContaining({
  rpID: "localhost",
  userID: expect.any(Uint8Array),
  userName: "Maya Chen",
  userDisplayName: "Maya Chen",
  authenticatorSelection: {
    residentKey: "required",
    userVerification: "required",
  },
}));

expect(verifyRegistrationResponse).toHaveBeenCalledWith(expect.objectContaining({
  expectedChallenge: "challenge",
  expectedOrigin: "http://localhost:3000",
  expectedRPID: "localhost",
  requireUserVerification: true,
}));
expect(createPasskeyUser).toHaveBeenCalledOnce();
expect(issueSession).toHaveBeenCalledWith(pendingUserId);
```

Also assert that canceled/invalid verification calls neither `createPasskeyUser` nor `issueSession`, and a database rate-limit failure returns a correlation reference without leaking the database error.

- [ ] **Step 2: Run registration tests and verify RED**

Run: `npm test -- src/lib/passkey-auth.test.ts src/app/api/auth/passkey/register/options/route.test.ts src/app/api/auth/passkey/register/verify/route.test.ts src/lib/auth.test.ts`

Expected: FAIL because registration orchestration and routes do not exist.

- [ ] **Step 3: Implement registration orchestration**

Generate a UUID without inserting a user, convert its 16 bytes to `Uint8Array`, generate required discoverable registration options, persist the returned challenge with pending UUID/name/return path, and return options. On verification, consume the challenge first, call `verifyRegistrationResponse`, reject when `verified` or `registrationInfo` is absent, then pass this exact credential shape into `createPasskeyUser`:

```ts
{
  id: registrationInfo.credential.id,
  publicKey: registrationInfo.credential.publicKey,
  counter: registrationInfo.credential.counter,
  transports: response.response.transports ?? [],
  deviceType: registrationInfo.credentialDeviceType,
  backedUp: registrationInfo.credentialBackedUp,
}
```

Issue the application session only after persistence succeeds.

- [ ] **Step 4: Implement JSON routes and safe errors**

Both routes accept POST. Options parses `{ name, returnTo }`; verify parses the browser response. Return `{ options }` or `{ verified: true, redirectTo }`. Expected errors return their safe status/message; unexpected errors log one UUID reference and return status 500 with `Unable to create an account. Reference: <uuid>`.

- [ ] **Step 5: Run registration tests and verify GREEN**

Run: `npm test -- src/lib/passkey-auth.test.ts src/app/api/auth/passkey/register/options/route.test.ts src/app/api/auth/passkey/register/verify/route.test.ts src/lib/auth.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit registration**

```bash
git add src/lib/passkey-auth.ts src/lib/passkey-auth.test.ts src/lib/auth.ts src/lib/auth.test.ts src/app/api/auth/passkey/register
git commit -m "feat: register passkey-only accounts"
```

### Task 4: Username-Less Passkey Authentication API

**Files:**
- Create: `src/app/api/auth/passkey/authenticate/options/route.ts`
- Create: `src/app/api/auth/passkey/authenticate/options/route.test.ts`
- Create: `src/app/api/auth/passkey/authenticate/verify/route.ts`
- Create: `src/app/api/auth/passkey/authenticate/verify/route.test.ts`
- Modify: `src/lib/passkey-auth.ts`
- Modify: `src/lib/passkey-auth.test.ts`

**Interfaces:**
- Produces: `beginPasskeyAuthentication(returnTo, clientAddress)` returning `PublicKeyCredentialRequestOptionsJSON`.
- Produces: `finishPasskeyAuthentication(response)` returning `{ redirectTo: string; user: PublicUser }`.
- Consumes: credential lookup/update, ceremony consumption, configuration, and `issueSession`.

- [ ] **Step 1: Write failing username-less authentication tests**

```ts
expect(generateAuthenticationOptions).toHaveBeenCalledWith(expect.objectContaining({
  rpID: "localhost",
  allowCredentials: [],
  userVerification: "required",
}));

expect(verifyAuthenticationResponse).toHaveBeenCalledWith(expect.objectContaining({
  expectedChallenge: "challenge",
  expectedOrigin: "http://localhost:3000",
  expectedRPID: "localhost",
  requireUserVerification: true,
  credential: expect.objectContaining({ id: "credential-id", counter: 0 }),
}));
expect(updatePasskeyCredential).toHaveBeenCalledWith({
  credentialId: "credential-id",
  counter: 1,
  backedUp: true,
});
```

Assert generic `Unable to sign in with that passkey` responses for unknown credential IDs, mismatched user handles, invalid assertions, and missing verification. Assert none issue a session.

- [ ] **Step 2: Run authentication tests and verify RED**

Run: `npm test -- src/lib/passkey-auth.test.ts src/app/api/auth/passkey/authenticate/options/route.test.ts src/app/api/auth/passkey/authenticate/verify/route.test.ts`

Expected: FAIL because authentication orchestration and routes do not exist.

- [ ] **Step 3: Implement authentication orchestration**

Generate options with an empty credential allow-list. On verify, consume the challenge, look up `response.id`, require the returned `response.response.userHandle` to decode to the credential owner's UUID bytes, then verify with the stored public key/counter/transports. Update the counter and backup state before issuing a session.

- [ ] **Step 4: Implement authentication JSON routes**

Options accepts `{ returnTo }`; verify accepts the assertion. Use the same safe error boundary as registration, with `Unable to sign in. Reference: <uuid>` for unexpected failures.

- [ ] **Step 5: Run authentication tests and verify GREEN**

Run: `npm test -- src/lib/passkey-auth.test.ts src/app/api/auth/passkey/authenticate/options/route.test.ts src/app/api/auth/passkey/authenticate/verify/route.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit authentication**

```bash
git add src/lib/passkey-auth.ts src/lib/passkey-auth.test.ts src/app/api/auth/passkey/authenticate
git commit -m "feat: sign in with discoverable passkeys"
```

### Task 5: Passkey-Only Authentication UI

**Files:**
- Modify: `src/components/auth-form.tsx`
- Modify: `src/components/auth-form.test.tsx`
- Modify: `src/app/sign-in/page.tsx`
- Modify: `src/app/sign-in/page.test.tsx`
- Modify: `src/app/sign-up/page.tsx`
- Create: `src/app/sign-up/page.test.tsx`
- Modify: `src/app/actions/auth.ts`
- Delete: `src/app/actions/auth.test.ts`

**Interfaces:**
- `AuthForm({ mode: "sign-in" | "sign-up", returnTo: string })` remains the page-facing component.
- Client calls the four Task 3/4 JSON endpoints and invokes `startRegistration` or `startAuthentication` from `@simplewebauthn/browser` directly inside a button click.
- `signOutAction` remains the only auth server action.

- [ ] **Step 1: Rewrite UI tests first**

Mock SimpleWebAuthn's browser functions and `fetch`. Assert sign-up has `Name` and `Create passkey`, sign-in has `Sign in with a passkey`, neither mode renders email/password inputs, return paths are included in options requests, pending controls disable, and safe API/native-prompt errors appear in `role="alert"`.

```ts
expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
expect(screen.getByText(/there is no account recovery/i)).toBeInTheDocument();
```

- [ ] **Step 2: Run UI tests and verify RED**

Run: `npm test -- src/components/auth-form.test.tsx src/app/sign-in/page.test.tsx src/app/sign-up/page.test.tsx`

Expected: FAIL because the current form still requires email/password and server actions.

- [ ] **Step 3: Implement the client ceremony UI**

Use local `pending` and `message` state. For registration, validate non-empty name in the browser for immediate accessibility, POST options, call `startRegistration({ optionsJSON })`, POST verification, then `window.location.assign(redirectTo)`. Authentication follows the same sequence using `startAuthentication({ optionsJSON })`. Treat `NotAllowedError` as `Passkey setup was canceled. You can try again.` or `Passkey sign-in was canceled. You can try again.`.

- [ ] **Step 4: Update pages and remove password actions**

Sign-up copy must state: `Your passkey is the only way to access this account. There is no email or password fallback and no account recovery.` Sign-in keeps the private-tracker explanation. Remove registration/sign-in server actions and retain only sign-out.

- [ ] **Step 5: Run UI tests and verify GREEN**

Run: `npm test -- src/components/auth-form.test.tsx src/app/sign-in/page.test.tsx src/app/sign-up/page.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit the UI**

```bash
git add src/components/auth-form.tsx src/components/auth-form.test.tsx src/app/sign-in src/app/sign-up src/app/actions/auth.ts
git rm src/app/actions/auth.test.ts
git commit -m "feat: replace auth forms with passkey controls"
```

### Task 6: Remove Email/Password Assumptions Across the App

**Files:**
- Modify: every `src/**/*.test.ts` and `src/**/*.test.tsx` fixture containing `PublicUser.email`
- Modify: `src/lib/domain.ts`
- Modify: `src/lib/domain.test.ts`
- Modify: `README.md`

**Interfaces:**
- Preserves all authorization and account-recognition behavior using `{ id, name, role, createdAt, updatedAt }`.
- Removes `emailSchema`, `passwordSchema`, password byte-length tests, bcrypt copy, and credential environment documentation.

- [ ] **Step 1: Run typecheck and record RED failures**

Run: `npm run typecheck`

Expected: FAIL at fixtures and code that still constructs or reads `PublicUser.email`, `passwordHash`, email auth schemas, or deleted server actions.

- [ ] **Step 2: Remove obsolete identity fields and update fixtures**

Every user fixture becomes:

```ts
{
  id: "user_1",
  name: "Test User",
  role: "member",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
}
```

Remove only authentication-specific email/password validation; retain any unrelated job contact validation.

- [ ] **Step 3: Run typecheck and unit tests and verify GREEN**

Run: `npm run typecheck && npm test`

Expected: PASS.

- [ ] **Step 4: Commit the compatibility cleanup**

```bash
git add src README.md
git commit -m "refactor: remove password identity assumptions"
```

### Task 7: Local Seed and Screenshot Virtual Passkeys

**Files:**
- Modify: `scripts/seed.mjs`
- Modify: `scripts/capture-screenshots.mjs`
- Modify: `scripts/lib/database-safety.mjs`
- Modify: `scripts/lib/database-safety.test.mjs`
- Modify: `.env.example`
- Modify: `README.md`

**Interfaces:**
- `assertSafeDatabaseSeed({ confirmation, databaseUrl })` no longer accepts a seed password.
- `assertSafeScreenshotConfig({ appUrl, browserExecutablePath })` no longer accepts identity secrets.
- Screenshot automation creates accounts through a Playwright CDP virtual authenticator.

- [ ] **Step 1: Write failing safety and tooling tests**

```js
expect(assertSafeDatabaseSeed({
  confirmation: "ISJOBS_LOCAL_ONLY",
  databaseUrl: "postgres://user:password@127.0.0.1:5432/isjobs_dev",
})).toMatchObject({ databaseName: "isjobs_dev" });

expect(assertSafeScreenshotConfig({
  appUrl: "http://localhost:3000",
  browserExecutablePath: "/usr/bin/chromium",
})).toMatchObject({ hostname: "localhost" });
```

Add source assertions that seed/screenshot scripts contain no `SEED_PASSWORD`, `SCREENSHOT_*_EMAIL`, `SCREENSHOT_PASSWORD`, password input fill, or `users.email` lookup.

- [ ] **Step 2: Run tooling tests and verify RED**

Run: `npm test -- scripts/lib/database-safety.test.mjs`

Expected: FAIL because the safety helpers still require credential secrets.

- [ ] **Step 3: Make seed data account-free**

Remove bcrypt, fixture users, private applications, season moderator grants, and user ownership from seeded jobs/audits. Include `passkey_credentials` and `webauthn_challenges` in the guarded truncate list. Continue seeding public seasons, universities, aliases, and jobs.

- [ ] **Step 4: Create screenshot accounts with virtual authenticators**

For each authenticated browser context, enable WebAuthn and add:

```js
{
  protocol: "ctap2",
  transport: "internal",
  hasResidentKey: true,
  hasUserVerification: true,
  isUserVerified: true,
  automaticPresenceSimulation: true,
}
```

Register `Screenshot Member` and `Screenshot Moderator` through `/sign-up`. After registration, query each user by exact display name; insert one member application and update the moderator role in the local database before capturing their authenticated pages. Keep the loopback URL and disposable database protections.

- [ ] **Step 5: Update environment and operator documentation**

Document `WEBAUTHN_RP_NAME=IS Jobs`, `WEBAUTHN_RP_ID=localhost`, and `WEBAUTHN_ORIGIN=http://localhost:3000` for local use, HTTPS production requirements, destructive user reset, no recovery, and the removal of credential environment values.

- [ ] **Step 6: Run tooling tests and verify GREEN**

Run: `npm test -- scripts/lib/database-safety.test.mjs scripts/lib/migrations.test.mjs && npm run db:migrations:check`

Expected: PASS.

- [ ] **Step 7: Commit tooling and docs**

```bash
git add scripts .env.example README.md
git commit -m "chore: adapt local tooling for passkeys"
```

### Task 8: Full Verification and Browser Smoke Test

**Files:**
- Create: `scripts/passkey-smoke.mjs`
- Modify: `package.json`
- Modify: `README.md`

**Interfaces:**
- Produces: `npm run test:passkey:browser`, a loopback-only smoke test that registers, signs out, and signs back in with a discoverable virtual credential and no identifier input.

- [ ] **Step 1: Add a failing browser-smoke precondition test**

Extract a config guard shared with screenshot safety and assert the script refuses non-loopback app URLs, missing browser paths, and missing disposable local database URLs.

- [ ] **Step 2: Run the guard test and verify RED**

Run: `npm test -- scripts/lib/database-safety.test.mjs`

Expected: FAIL because the passkey smoke guard does not exist.

- [ ] **Step 3: Implement the smoke script**

Launch Chromium, attach one CTAP2 internal virtual authenticator with resident-key and verification support, register a unique display name, confirm `/dashboard`, submit sign-out, revisit `/sign-in`, click **Sign in with a passkey**, and confirm `/dashboard` again. Assert the sign-in page has no email or password fields.

- [ ] **Step 4: Run focused browser smoke when local prerequisites are available**

Run: `DATABASE_URL='postgres://user:password@127.0.0.1:5432/isjobs_test' NEXT_PUBLIC_APP_URL='http://localhost:3000' BROWSER_EXECUTABLE_PATH='/path/to/chromium' npm run test:passkey:browser`

Expected: PASS after a migrated disposable database and local server are running. If those prerequisites are unavailable, record the exact missing prerequisite and rely on route/unit coverage without claiming browser-smoke success.

- [ ] **Step 5: Run the complete release gate**

Run: `npm run check`

Expected: ESLint, TypeScript, Vitest, production build, and high-severity production dependency audit all exit 0.

- [ ] **Step 6: Review requirements and final diff**

Run:

```bash
rg -n "bcrypt|password_hash|signInWithPassword|registerWithPassword|SCREENSHOT_.*EMAIL|SCREENSHOT_PASSWORD|SEED_PASSWORD" src scripts README.md .env.example package.json
git diff --check
git status --short
git diff --stat main...HEAD
```

Expected: no live password-auth references, no whitespace errors, and only passkey-authentication scope changes.

- [ ] **Step 7: Commit final verification assets**

```bash
git add scripts/passkey-smoke.mjs scripts/lib/database-safety.mjs scripts/lib/database-safety.test.mjs package.json package-lock.json README.md
git commit -m "test: add passkey browser smoke coverage"
```
