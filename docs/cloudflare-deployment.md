# Cloudflare Workers deployment

IS Jobs uses the OpenNext Cloudflare adapter, retaining Supabase Postgres as the
application database. A small Worker forwards dynamic requests to a SQLite-backed
Durable Object in a separate runtime Worker that runs Next.js. This uses the
object's default 30-second CPU budget while keeping the router within the Workers
Free CPU allowance. D1 stores only Next.js cache-tag metadata. No application schema migration is
required for this hosting change.

## Build and local preview

Use Node.js 22 or newer and the committed npm lockfile. Set `.env.local` using
`.env.example`. A production build prerenders public reference data, so it needs
a reachable, migrated database and an HTTPS `NEXT_PUBLIC_APP_URL`.

```bash
npm ci
npm run check
npm run build:worker
npm run preview
```

`build` is the standard Next.js build; `build:worker` runs it and bundles the
Worker. `preview` populates local cache bindings and starts workerd. Rebuild the
Worker after source changes. Keep local runtime secrets in ignored `.dev.vars`;
Next.js `.env.local` alone does not configure Wrangler runtime bindings.

For a production-mode preview, use HTTPS and set `NEXT_PUBLIC_APP_URL` and
`WEBAUTHN_ORIGIN` to the preview origin, with `WEBAUTHN_RP_ID=localhost`. Use only
a disposable loopback Postgres database for browser authentication tests. Do not
reuse production passkeys on a preview domain.

## Resources and private deployment configuration

The checked-in `wrangler.jsonc` contains public example resource names and a
placeholder D1 ID. Copy it to ignored `wrangler.production.jsonc` and enter the
resource IDs returned by Cloudflare there. Do not commit account IDs, database
IDs, connection strings, or credentials.

Production uses a second, small Worker configured by `wrangler.router.jsonc`.
Copy it to ignored `wrangler.router.production.jsonc` and configure its account
and production routes there. Its external Durable Object binding must reference
the runtime Worker's name. Keep the runtime configuration's production routes
empty; the router owns those routes. Both Workers use the same built assets.
Local `preview` continues to use the single runtime Worker.

After initially deploying both Workers, point the private runtime configuration's
`WORKER_SELF_REFERENCE` service binding at `isjobs-router` and redeploy the runtime.
This also sends cache revalidation through the small router. Keep the checked-in
local configuration's self-reference unchanged for single-Worker previews.

After authenticating with `npx wrangler login` (use `--device --browser=false` in
a remote workspace), create the cache resources once:

```bash
npx wrangler r2 bucket create isjobs-next-cache
npx wrangler d1 create isjobs-next-tags
```

Update the private configuration's D1 ID. The OpenNext deploy command creates
and updates the cache-tag table and populates the R2 incremental cache. Durable
Object migrations initialize the revalidation queue and application runtime.
These migrations are separate from the application's Postgres migrations.

Configure these non-secret variables in the private configuration's `vars`:

- `NEXT_PUBLIC_APP_URL`: the existing canonical HTTPS application origin; also
  supply it when building, because Next.js embeds public variables in the bundle.
- `WEBAUTHN_RP_NAME`, `WEBAUTHN_RP_ID`, and `WEBAUTHN_ORIGIN`: preserve the existing
  production values so existing passkeys remain usable.
- `MCP_ALLOWED_ORIGINS`: preserve any explicitly allowed integration origins.

Use the same canonical origin for OAuth issuer/resource metadata and browser
same-origin checks. Keep `.dev.vars` out of production deployment commands.

### Postgres connectivity

The recommended production connection is a `HYPERDRIVE` binding connected to
Supabase's **direct** Postgres endpoint, using the existing application database
role. Do not put a second transaction pooler in front of Hyperdrive. Create the
Hyperdrive configuration through the authenticated Cloudflare dashboard or CLI,
then put its ID in the ignored deployment configuration:

```jsonc
"hyperdrive": [
  { "binding": "HYPERDRIVE", "id": "<private Hyperdrive ID>" }
]
```

Disable Hyperdrive query caching for this configuration: authentication,
rate-limit, tracker, and moderation reads require current database state. Keep
application public-data caching in OpenNext, where mutations invalidate tags.
Use secret input or the dashboard for database credentials; avoid putting a
connection string in a command, log, or committed file.

If the previous host cannot export its database credential, provision a dedicated
server-side login for the Worker. Give it the required application-table DML,
sequence access, and schema usage, plus `BYPASSRLS` for this application's
server-enforced authorization model. Keep the deny-all Data API policies intact.
The runtime login should have no schema creation, role administration, or
migration-ledger write privileges. Bound its connections and statement duration,
and keep its generated password in private deployment configuration.

Alternatively, set `DATABASE_URL` as a Worker secret using
`npx wrangler secret put DATABASE_URL --config wrangler.production.jsonc`.
The code prefers Hyperdrive when bound and falls back to `DATABASE_URL` for
local development and builds. Direct clients are reused only within the same Worker execution context;
connections are never shared across Worker requests. Direct-query clients close
through `next/after`, and read clients close after the operation settles.

## Verification and deployment

Build and review before deploying:

```bash
npm run check
npm run build:worker -- --config wrangler.production.jsonc
npm run deploy -- --config wrangler.production.jsonc
npx wrangler deploy --config wrangler.router.production.jsonc
```

Deployment requires an authenticated account, configured resources, runtime
variables/secrets, and an explicit deployment request. Keep the current host
available until the Worker passes checks. Before changing DNS, verify:

- Public pages, job search, university profiles, static assets and security headers.
- HTML/Markdown negotiation, `.md` URLs, and Server Action POST requests.
- Existing passkey and password sign-in, session cookies, and private trackers.
- REST and MCP scope enforcement, OAuth, and CORS behavior.
- Job publication/edit/unpublication immediately refreshes public data.
- Health checks, query deadlines, and concurrent requests to the same Worker.

Use Cloudflare's trusted `CF-Connecting-IP` for rate-limit identity; arbitrary
forwarded headers are ignored. Do not put an untrusted proxy in front of the
Worker that can supply this header. Preserve HTTPS and the existing canonical
hostname when switching DNS. Vercel remains a rollback destination until cutover
has been verified; do not disable it as part of resource setup.

## Cache and runtime behavior

R2 stores Next's incremental/data cache, D1 tracks tag invalidations, and a
Durable Object queue coordinates time-based revalidation. Cache interception is
disabled. Public API responses require HTTP revalidation rather than maintaining
a separate CDN response cache; Next's tagged public-data cache remains active.
Do not add a Cloudflare Cache Everything rule to API, authenticated, or negotiated
HTML/Markdown responses. Custom caching must preserve `Vary: Accept`, private
responses, Server Actions, and mutation invalidation.

`src/middleware.ts` deliberately uses the Edge-compatible middleware convention:
OpenNext does not currently support Next.js Node middleware (`proxy.ts`). Next.js
may print a deprecation warning; retain this convention while the adapter requires
it. Vercel-specific analytics and cache-control APIs have been removed.

Password hashing retains its existing scrypt parameters. Dynamic rendering and
password hashing run inside `AppRuntime`, which has a default 30-second CPU budget
on the Free plan. The separate router Worker only forwards requests, avoiding
the application bundle's cold-start cost at the edge. Each application
request receives a distinct execution context so database sockets remain scoped
to that request, even though the Durable Object instance is reused. Static assets
are served by Workers Assets. Verify password sign-in on the deployed runtime
before cutover.

The application uses one named Durable Object. Its requests can overlap while
waiting for I/O, but CPU work runs on one thread. This suits a modest-traffic site;
monitor latency and overload errors as traffic grows. The Free plan currently
includes 100,000 Durable Object requests and 13,000 GB-seconds per day, shared with
other Durable Objects in the account. Worker, Hyperdrive, R2, and D1 quotas also
apply. Exhausting a Free quota can cause errors until the quota resets. See
[Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
and [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
for current allowances. A paid plan can increase capacity without changing the
application's authentication or request isolation.
