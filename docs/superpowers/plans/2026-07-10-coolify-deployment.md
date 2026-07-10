# IS Jobs Coolify Deployment Plan

> **For agentic workers:** Execute each task in order and record the final Coolify UUIDs in the VM control-plane runbook.

**Goal:** Deploy the private `alanzchen/isjobs` repository to production at `https://isjobs.cool.zenan.ch` with managed PostgreSQL, repeatable migrations, health monitoring, and a verified rollback path.

**Architecture:** Coolify builds the Next.js application from the private GitHub repository through a read-only repository deploy key. A private managed PostgreSQL resource shares the production environment. The application runs the idempotent migration ledger before `next start`; Traefik terminates TLS and routes the public hostname to port 3000.

**Tech Stack:** Coolify, Nixpacks, Node.js 22, Next.js 16, PostgreSQL, Traefik/Let's Encrypt.

## Task 1: Preflight

- Confirm Coolify API health, host runtime health, production project/environment UUIDs, and available destination.
- Confirm `isjobs.cool.zenan.ch` resolves to the Coolify host and is not assigned to another resource.
- Confirm `main` is clean, pushed, private, and passing CI.

## Task 2: Private source access

- Generate a dedicated Ed25519 deploy key with no passphrase.
- Add only the public half to `alanzchen/isjobs` as a read-only GitHub deploy key.
- Store the private half in Coolify and retain no private-key copy in the repository.

## Task 3: Data and application resources

- Create a private PostgreSQL database named `isjobs` with unique generated credentials.
- Create a Coolify application from `git@github.com:alanzchen/isjobs.git`, branch `main`, using Nixpacks and port 3000.
- Configure `DATABASE_URL`, `NEXT_PUBLIC_APP_URL=https://isjobs.cool.zenan.ch`, and `NODE_ENV=production` as runtime variables.
- Use `node scripts/migrate.mjs && npm start` as the start command.

## Task 4: Routing and health

- Assign `https://isjobs.cool.zenan.ch` and enable the `/api/health` check on port 3000.
- Require HTTP-to-HTTPS redirection and a publicly trusted certificate.
- Keep PostgreSQL private with no published host port.

## Task 5: Deployment verification

- Deploy `main` and wait for a terminal Coolify result.
- Verify migration completion, container health, and a successful database query.
- Verify the home page and `/api/health`, `/api/jobs`, and protected dashboard behavior.
- Verify TLS hostname/issuer, redirect behavior, and production security headers.

## Task 6: Operations and rollback

- Record resource UUIDs, non-secret environment keys, update/redeploy procedure, backup schedule, and diagnostic commands in `docs/services/ISJOBS_COOLIFY_SETUP.md` in the VM control plane.
- Add a chronological deployment entry to `docs/history/AGENTS_COOLIFY_HISTORY.md`.
- Roll back application code by redeploying the last known-good Git commit. Preserve the database volume; only apply forward migrations, and restore from a verified backup if data rollback is required.
