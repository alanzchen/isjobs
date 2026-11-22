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

OpenNext 1.20.15 requires Next.js `>=15.5.28 <16 || >=16.4.1`; the previous
16.2.x version is outside that range. The migration therefore uses Next.js and
its matching ESLint config at 16.4.4. This version also removes the experimental
scroll-handler flag and generates the root-parameter import in `next-env.d.ts`.
Keep those generated types aligned with the installed framework. The `glob`
override patches [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)
in the adapter's dependency tree.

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

### Optional Wayback captures

Set `WAYBACK_ACCESS_KEY` and `WAYBACK_SECRET_KEY` as **Worker secrets** on the application
(runtime) Worker, not the router or frontend. Configure `WAYBACK_ALLOWED_HOSTS` as a runtime
variable with exact, reviewed hostnames serving public employer job postings. Omit the host list
or either key to keep automatic capture requests off. No Postgres migration is required. See
[the snapshot behavior in the README](../README.md#wayback-snapshots-on-job-updates).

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
local development and builds. Worker requests reuse a bounded read pool and a
separate single-connection mutation pool within their execution context;
connections are never shared across Worker requests. The application runtime
closes these pools after the response stream and registered background work
settle, including failed or cancelled responses. Database reads use the
Cloudflare context's `waitUntil` directly, so cached loaders do not depend on a
Next `after()` scope. Node development/build processes reuse bounded pools with
an idle timeout; scripts and tests can call `closeNodeDatabasePools()` when done.

## Verification and deployment

Build and review before deploying:

```bash
npm run check
npm run build:worker -- --config wrangler.production.jsonc
node scripts/deploy-cloudflare.mjs
```

The deployment script validates both private configurations, removes cached
public records from the build database, initializes only D1 cache-tag metadata,
uploads the remaining R2 cache entries, publishes the runtime followed by the
router, and checks the live site. It does not run Postgres migrations or seed
production data. It supports Wrangler login locally and an API token in CI.

During the two-Worker rollout, an older router may not have an asset referenced
by fresh HTML. Its `/_next/static/` miss reaches the application object, which
can serve that asset from the runtime's matching Assets binding. This covers the
rollout interval; it does not provide version affinity for already-open tabs or
old Server Actions. Before a manual release, record both Workers' current active
version IDs. For a compatible code-only rollback, restore the router first and
then the runtime using those exact versions. R2, D1, and Durable Object data are
not rolled back with code; do not roll back across incompatible object migrations.

### Automatic deployment from main

`.github/workflows/cloudflare-deploy.yml` runs on every push to `main`, with a
manual dispatch restricted to the same branch. Deployments are serialized and
an active release is never cancelled by a newer push. The job uses the
`cloudflare-production` GitHub environment and read-only repository permissions.

Configure `CLOUDFLARE_API_TOKEN` at repository or environment scope. Use an Edit
Cloudflare Workers token restricted to the deployment account and zone, including
Zone Read, Workers Scripts Read or Edit, D1 Edit, and Workers R2 Storage Edit.
The workflow's public canonical origin selects exactly one active zone, verifies
both existing Workers and the canonical route, and reads their settings to recover
resource IDs and plain variables. It never downloads Worker source or Hyperdrive
credentials. Compatibility settings and Durable Object migrations remain controlled
by the checked-in templates. Unknown binding types or ambiguous accounts stop the
deployment; they are not silently discarded.

Optional `CLOUDFLARE_RUNTIME_CONFIG_JSON` and `CLOUDFLARE_ROUTER_CONFIG_JSON` secrets
override discovery. Supply both as complete, reviewed JSON configurations without
JSONC comments. Keep the production database credential in Hyperdrive; it is not a
CI secret. The job runs checks, migrates and integration-tests only its disposable
Postgres service, and builds with the
canonical public/authentication settings. Public-data build caches are removed
before uploading so empty or synthetic build records cannot reach production.
The Cloudflare token is available only to configuration discovery and publication,
never dependency installation, tests, or the build. Private
configuration files are removed when the job finishes. If publication fails,
inspect the active versions of both Workers before retrying: the runtime may
already have changed even if the router step failed.

Deployment requires an authenticated account, configured resources, runtime
variables/secrets, and an explicit deployment request. Keep the current host
available until the Worker passes checks. Before changing DNS, verify:

- Public pages, job search, university profiles, static assets and security headers.
- HTML/Markdown negotiation, `.md` URLs, and Server Action POST requests.
- Existing passkey and password sign-in, session cookies, and private trackers.
- REST and MCP scope enforcement, OAuth, and CORS behavior.
- Job publication/edit/unpublication immediately refreshes public data.
- Health checks, query deadlines, and concurrent requests to the same Worker.

Rate-limit identity uses `CF-Connecting-IP` only inside a Cloudflare request
context. On the Vercel rollback host (`VERCEL=1` with no Cloudflare context), it
uses Vercel's [`X-Vercel-Forwarded-For`](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for).
Malformed addresses, forwarding chains, and headers from the other host are
ignored. An unidentified host, including plain `next dev`, uses a shared
`unknown` bucket rather than trusting client-supplied proxy headers. Do not put
an untrusted proxy in front of either host. Preserve HTTPS and the existing canonical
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
waiting for I/O, but CPU work runs on one thread in one location. Distant users
pay that location's network latency; concurrent requests share isolate memory,
and an object reset can fail all requests in flight. This is a deliberate
trade-off for modest traffic on the Free plan. Monitor latency, memory, and
overload errors as traffic grows. The six simultaneous outgoing connection limit
is per request, not one shared limit across all requests to the object.

Adding object names can distribute load and failures, but each active object
incurs its own duration usage. Per-colo or unbounded sharding could exhaust the
Free allowance sooner; measure traffic before introducing a bounded shard pool.
The Free plan currently
includes 100,000 Durable Object requests and 13,000 GB-seconds per day, shared with
other Durable Objects in the account. Worker, Hyperdrive, R2, and D1 quotas also
apply. Exhausting a Free quota can cause errors until the quota resets. See
[Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
and [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
for current allowances. A paid plan can increase capacity without changing the
application's authentication or request isolation.
