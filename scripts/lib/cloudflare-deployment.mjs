import { readdir, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const runtimeConfigFile = "wrangler.production.jsonc";
export const routerConfigFile = "wrangler.router.production.jsonc";
export const cacheTagTableSql = "CREATE TABLE IF NOT EXISTS revalidations (tag TEXT NOT NULL, revalidatedAt INTEGER NOT NULL, stale INTEGER, expire INTEGER default NULL, UNIQUE(tag) ON CONFLICT REPLACE);";

const buildVariableNames = [
  "NEXT_PUBLIC_APP_URL", "WEBAUTHN_RP_NAME", "WEBAUTHN_RP_ID", "WEBAUTHN_ORIGIN", "MCP_ALLOWED_ORIGINS",
];

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

export function validateDeploymentConfigs(runtime, router) {
  requireCondition(runtime?.name === "isjobs" && router?.name === "isjobs-router", "Unexpected Worker names");
  requireCondition(typeof runtime.account_id === "string" && /^[a-f0-9]{32}$/i.test(runtime.account_id)
    && runtime.account_id === router.account_id, "Worker accounts must match");
  requireCondition(runtime.main === "cloudflare/worker.ts" && router.main === "cloudflare/router.ts", "Unexpected Worker entrypoints");
  requireCondition(!runtime.limits && !router.limits, "Paid-only Worker limits must not be configured");
  requireCondition((runtime.routes ?? []).length === 0, "Only the router may own production routes");
  requireCondition(runtime.assets?.directory === ".open-next/assets" && router.assets?.directory === ".open-next/assets", "Both Workers must use the same built assets");
  requireCondition(runtime.assets?.binding === "ASSETS" && router.assets?.binding === "ASSETS", "Both Workers must bind their built assets as ASSETS");
  requireCondition(runtime.services?.some((binding) => binding.binding === "WORKER_SELF_REFERENCE" && binding.service === router.name), "Runtime revalidation must use the router");
  requireCondition(runtime.durable_objects?.bindings?.some((binding) => binding.name === "ISJOBS_RUNTIME" && binding.class_name === "AppRuntime"), "Missing application Durable Object binding");
  requireCondition(runtime.durable_objects?.bindings?.some((binding) => binding.name === "NEXT_CACHE_DO_QUEUE" && binding.class_name === "DOQueueHandler"), "Missing revalidation queue Durable Object binding");
  requireCondition(router.durable_objects?.bindings?.some((binding) => binding.name === "ISJOBS_RUNTIME"
    && binding.class_name === "AppRuntime" && binding.script_name === runtime.name), "Router must reference the application Durable Object");
  requireCondition(runtime.hyperdrive?.some((binding) => binding.binding === "HYPERDRIVE" && /^[a-f0-9]{32}$/i.test(binding.id ?? "")), "Missing production Hyperdrive binding");
  requireCondition(!Object.hasOwn(runtime.vars ?? {}, "DATABASE_URL") && !Object.hasOwn(router.vars ?? {}, "DATABASE_URL"), "Production database credentials must stay in Hyperdrive");
  requireCondition(runtime.r2_buckets?.some((binding) => binding.binding === "NEXT_INC_CACHE_R2_BUCKET" && binding.bucket_name), "Missing incremental cache bucket");
  requireCondition(runtime.d1_databases?.some((binding) => binding.binding === "NEXT_TAG_CACHE_D1"
    && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(binding.database_id ?? "")
    && binding.database_id !== "00000000-0000-0000-0000-000000000000"), "Missing cache-tag database");

  const vars = runtime.vars ?? {};
  for (const name of buildVariableNames.slice(0, 4)) {
    requireCondition(typeof vars[name] === "string" && vars[name].length > 0 && !/[\r\n]/.test(vars[name]), `Missing or invalid ${name}`);
  }
  requireCondition(vars.MCP_ALLOWED_ORIGINS === undefined || (typeof vars.MCP_ALLOWED_ORIGINS === "string"
    && !/[\r\n]/.test(vars.MCP_ALLOWED_ORIGINS)), "Invalid MCP_ALLOWED_ORIGINS");
  let origin;
  try { origin = new URL(vars.NEXT_PUBLIC_APP_URL); } catch { throw new Error("Invalid canonical application origin"); }
  requireCondition(origin.protocol === "https:" && origin.origin === vars.NEXT_PUBLIC_APP_URL, "Canonical application URL must be an HTTPS origin");
  requireCondition(vars.WEBAUTHN_ORIGIN === origin.origin, "WebAuthn origin must preserve the canonical origin");
  requireCondition(origin.hostname === vars.WEBAUTHN_RP_ID || origin.hostname.endsWith(`.${vars.WEBAUTHN_RP_ID}`), "WebAuthn RP ID must match the canonical host");
  requireCondition(router.routes?.some((route) => route.pattern === `${origin.hostname}/*`), "Router must own the canonical application route");
  return {
    origin: origin.origin,
    buildVariables: Object.fromEntries(buildVariableNames.map((name) => [name, vars[name] ?? ""])),
  };
}

export async function readDeploymentConfigs(directory = process.cwd()) {
  const [runtime, router] = await Promise.all([runtimeConfigFile, routerConfigFile].map(async (file) => {
    try { return JSON.parse(await readFile(path.join(directory, file), "utf8")); }
    catch { throw new Error(`A valid private JSON configuration is required in ${file}`); }
  }));
  return { runtime, router, ...validateDeploymentConfigs(runtime, router) };
}

export function assertDisposableBuildDatabase(databaseUrl) {
  let database;
  try { database = new URL(databaseUrl); } catch { throw new Error("A disposable build database is required"); }
  requireCondition(["postgres:", "postgresql:"].includes(database.protocol)
    && ["localhost", "127.0.0.1", "[::1]"].includes(database.hostname)
    && /_test$/.test(decodeURIComponent(database.pathname)), "Build migrations and integration checks require a disposable loopback database ending in _test");
}

export function redactDeploymentOutput(value, configs, env = process.env) {
  const privateValues = new Set();
  function collect(item) {
    if (typeof item === "string" && item.length >= 4) {
      privateValues.add(item);
      try { privateValues.add(new URL(item).hostname); } catch { /* Not a URL. */ }
    } else if (item && typeof item === "object") {
      Object.values(item).forEach(collect);
    }
  }
  configs.forEach(collect);
  for (const [name, secret] of Object.entries(env)) {
    if (/(?:TOKEN|SECRET|PASSWORD|DATABASE_URL|PRIVATE_KEY)/.test(name)) collect(secret);
  }
  let output = String(value);
  for (const secret of [...privateValues].filter(Boolean).sort((a, b) => b.length - a.length)) {
    output = output.replaceAll(secret, "[redacted]");
  }
  return output;
}

export function runDeploymentCommand(label, command, args, { env = process.env, configs = [] } = {}) {
  console.log(label);
  const result = spawnSync(command, args, { env, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (result.error || result.status !== 0) {
    const detail = redactDeploymentOutput(`${result.stdout ?? ""}\n${result.stderr ?? ""}\n${result.error?.message ?? ""}`, configs, env);
    throw new Error(`${label} failed (exit ${result.status ?? "unknown"}).\n${detail.slice(-12000)}`);
  }
}

function containsPublicTags(value) {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value.tags) && value.tags.some((tag) => typeof tag === "string" && tag.startsWith("public-"))) return true;
  const headerTags = value.headers?.["x-next-cache-tags"];
  if (typeof headerTags === "string" && headerTags.split(",").some((tag) => tag.trim().startsWith("public-"))) return true;
  return Object.values(value).some((nested) => containsPublicTags(nested));
}

export async function removePublicBuildCache(cacheDirectory) {
  let removed = 0;
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      requireCondition(!entry.isSymbolicLink(), "Build cache must not contain symlinks");
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) {
        let value;
        try { value = JSON.parse(await readFile(file, "utf8")); }
        catch { throw new Error("Invalid build cache entry; refusing to publish it"); }
        if (containsPublicTags(value)) { await unlink(file); removed += 1; }
      }
    }
  }
  await walk(cacheDirectory);
  return removed;
}

export async function verifyCloudflareDeployment(origin) {
  for (const [route, status] of [["/api/health", 200], ["/sign-in", 200], ["/api/v1/jobs?limit=1", 200], ["/index.md", 200], ["/api/v1/tracker/applications", 401]]) {
    const response = await fetch(new URL(route, origin), { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    requireCondition(response.status === status, `Deployment smoke check failed for ${route}: HTTP ${response.status}`);
    requireCondition(!response.headers.has("x-vercel-id"), "Production is still served by the previous host");
    await response.arrayBuffer();
  }
  console.log("Production health, public pages, and private API access checks passed.");
}
