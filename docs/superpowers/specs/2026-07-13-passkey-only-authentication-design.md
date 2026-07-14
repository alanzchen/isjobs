# Passkey-Only Authentication Design

## Goal

Replace email-and-password authentication with one discoverable passkey per account. New accounts collect only a display name. Returning users choose their passkey through the browser or operating system and never enter an email address, username, or password.

No existing account identities or private account data need to survive the deployment. There is no self-service recovery: losing access to the only passkey means losing access to that account. An operator may perform an exceptional database repair, but the product does not expose a recovery flow.

## Chosen Approach

Use `@simplewebauthn/server` and `@simplewebauthn/browser` for WebAuthn option generation, browser ceremonies, and response verification. Keep the application's existing opaque session cookies, Postgres-backed sessions, user roles, and authorization helpers.

This limits the change to account creation and authentication. Adopting a full authentication framework would replace working session and authorization code, while implementing WebAuthn primitives directly would create unnecessary security and maintenance risk.

## Account and Credential Model

The `users` table retains:

- the opaque UUID primary key;
- display name;
- role;
- created and updated timestamps.

Email and password-hash columns are removed. Display names are not unique and are never used to authorize a request.

Add a `passkey_credentials` table containing:

- a unique credential ID;
- a unique user ID foreign key;
- the credential public key;
- signature counter;
- transports;
- credential device type and backup state; and
- created and updated timestamps.

The unique user ID constraint enforces exactly one logical passkey per account. A synced passkey may be available on several devices while remaining one credential row. There is no add, replace, rename, or delete-passkey screen.

Add a short-lived `webauthn_challenges` table containing a hashed ceremony token, challenge, ceremony type, pending user metadata for registration, safe return path, expiry, and creation timestamp. A separate HTTP-only cookie carries the opaque ceremony token. Challenges expire after five minutes and are consumed once.

## Deployment Reset

The schema migration deletes all existing users before removing email and password fields. Existing foreign-key behavior then:

- deletes sessions, saved filters, private applications, application events, and season moderator grants;
- clears user links from season maintainers; and
- preserves public jobs and audit records while clearing deleted actor references.

The deployment is intentionally destructive for account-owned data. The application has no production accounts that need migration.

## Registration Flow

The `/sign-up` page contains a display-name field, a concise no-recovery warning, and a **Create passkey** button.

1. The client submits the display name and validated `returnTo` path to a registration-options endpoint.
2. The server validates and bounds the name, rate-limits by client address, creates a pending UUID user handle, and generates registration options with a discoverable credential and required user verification.
3. The server stores the challenge and pending account metadata, sets the short-lived ceremony cookie, and returns the public options.
4. The browser invokes the native passkey creation UI from the button's user gesture.
5. The client sends the attestation response to the verification endpoint.
6. The server atomically consumes the registration challenge and verifies the challenge, expected origin, relying-party ID, and required user verification.
7. In one database transaction, the server creates the user and their sole credential. It then issues the existing 30-day application session and redirects to the safe return path.

The user row is not created before successful passkey verification, so canceled ceremonies do not leave orphan accounts. The opaque UUID is encoded as WebAuthn user-handle bytes; it contains no display name or other identifying data.

## Sign-In Flow

The `/sign-in` page contains one **Sign in with a passkey** button and no identifier field.

1. The client requests authentication options, including its validated `returnTo` path.
2. The server rate-limits by client address, generates options with no credential allow-list, requires user verification, and stores a short-lived challenge.
3. The button opens the browser's discoverable-credential chooser.
4. The client sends the assertion response to the verification endpoint.
5. The server atomically consumes the challenge, finds the credential by its credential ID, and verifies the signature, challenge, origin, relying-party ID, user handle, and user verification.
6. The server updates the credential counter and backup metadata, issues the existing session cookie, and redirects to the safe return path.

The passkey chooser identifies the account; IS Jobs does not ask for a username or email. Conditional autofill is unnecessary for the initial version because the sign-in page has no identifier input.

## Configuration and Security Boundaries

Production configuration explicitly defines the WebAuthn relying-party name, relying-party ID, and allowed origin. Production fails closed when configuration is missing or inconsistent. Local development uses `localhost` and its exact development origin.

Production WebAuthn runs only over HTTPS. Registration and authentication both require user verification. Verification never trusts display names, client-supplied user IDs, redirect destinations, origin values, or credential metadata.

Challenge cookies are HTTP-only, same-site, secure in production, path-scoped to the authentication API, and short-lived. Stored ceremony tokens are hashed. Safe-return validation remains identical to the current behavior. Expired challenge rows are removed opportunistically.

Authentication option generation is rate-limited by client address. Verification errors remain generic and do not reveal whether a credential or account exists. Existing correlation references remain available for unexpected server failures.

## Roles and Operational Accounts

Every self-registered account starts as `member`. Existing role and season-moderator authorization continues to use the opaque user UUID.

There is no new account-administration UI. Privileged roles remain an explicit operator action in Postgres after the person has registered their passkey. Operators must identify the intended row by UUID rather than treating a non-unique display name as identity. Admins and moderators also receive exactly one passkey and the same no-recovery behavior in this initial version.

## User-Facing Errors

- A canceled native prompt leaves the user on the page with a neutral retry message.
- An expired or already-consumed challenge asks the user to restart the ceremony.
- Unsupported browsers receive a clear message that a WebAuthn-capable browser and device are required.
- Duplicate or invalid credentials return a generic registration failure without exposing account details.
- Invalid authentication assertions return a generic sign-in failure.
- Missing production WebAuthn configuration fails closed and logs a correlation reference.
- Sign-up copy states that there is no email/password fallback and no account recovery if the passkey is lost.

## Existing Code and Tooling Changes

- Replace password auth functions, validation schemas, server actions, and form fields with passkey ceremony endpoints and client controls.
- Preserve `getCurrentUser`, page/action guards, sign-out, session storage, and session cookie behavior.
- Update user database queries and types so private or public values never imply an email address or password hash.
- Change authentication rate-limit keys from email-plus-address to passkey-appropriate address and credential keys.
- Remove bcrypt and add the SimpleWebAuthn browser/server packages.
- Update seed and screenshot tooling so it does not require fixture email addresses or passwords. Browser automation creates passkeys through a virtual authenticator when authenticated screenshots are needed.
- Update documentation and environment examples for the relying-party configuration and the destructive account reset.

## Testing

Use test-driven development for each behavior. Coverage includes:

- registration options use an opaque user handle, discoverable credentials, and required verification;
- canceled or failed registration creates no user;
- verified registration atomically creates exactly one user and credential and issues a session;
- the database rejects a second credential for the same user;
- authentication options are username-less and require verification;
- valid assertions update credential state and issue a session;
- invalid challenge, origin, relying-party ID, signature, credential, user handle, or verification state does not issue a session;
- challenges expire, are single-use, and cannot be replayed concurrently;
- unsafe return paths remain blocked;
- rate limiting fails closed when its database check is unavailable;
- auth pages contain no email or password controls and expose accessible pending/error states;
- signed-in dashboards, submissions, trackers, and moderator authorization continue to work with the reduced public user shape;
- migration checks cover the destructive user reset, obsolete-column removal, new constraints, and preserved public job rows; and
- a browser smoke test uses a virtual authenticator to register, sign out, and sign back in without entering an identifier.

## Out of Scope

- Multiple passkeys per account.
- Passkey replacement or deletion.
- Email, password, username, magic-link, social-login, or recovery-code fallbacks.
- Self-service account recovery or account-data transfer.
- Account and role administration screens.
- Migrating existing account identities, sessions, tracker data, saved filters, or moderator grants.
