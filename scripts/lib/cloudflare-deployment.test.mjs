// @vitest-environment node
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  assertDisposableBuildDatabase,
  redactDeploymentOutput,
  removePublicBuildCache,
  runDeploymentCommand,
  validateDeploymentConfigs,
  verifyCloudflareDeployment,
} from "./cloudflare-deployment.mjs";

const temporaryDirectories = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

function exampleConfigs() {
  const runtime = {
    name: "isjobs",
    main: "cloudflare/worker.ts",
    account_id: "1".repeat(32),
    assets: { directory: ".open-next/assets", binding: "ASSETS" },
    routes: [],
    services: [{ binding: "WORKER_SELF_REFERENCE", service: "isjobs-router" }],
    durable_objects: { bindings: [
      { name: "ISJOBS_RUNTIME", class_name: "AppRuntime" },
      { name: "NEXT_CACHE_DO_QUEUE", class_name: "DOQueueHandler" },
    ] },
    hyperdrive: [{ binding: "HYPERDRIVE", id: "2".repeat(32) }],
    d1_databases: [{ binding: "NEXT_TAG_CACHE_D1", database_id: "11111111-2222-3333-4444-555555555555" }],
    r2_buckets: [{ binding: "NEXT_INC_CACHE_R2_BUCKET", bucket_name: "synthetic-cache" }],
    vars: {
      NEXT_PUBLIC_APP_URL: "https://jobs.example.test",
      WEBAUTHN_RP_NAME: "Synthetic Jobs",
      WEBAUTHN_RP_ID: "jobs.example.test",
      WEBAUTHN_ORIGIN: "https://jobs.example.test",
      MCP_ALLOWED_ORIGINS: "",
    },
  };
  const router = {
    name: "isjobs-router",
    main: "cloudflare/router.ts",
    account_id: runtime.account_id,
    assets: { directory: ".open-next/assets", binding: "ASSETS" },
    routes: [{ pattern: "jobs.example.test/*", zone_name: "example.test" }],
    durable_objects: { bindings: [{ name: "ISJOBS_RUNTIME", class_name: "AppRuntime", script_name: "isjobs" }] },
  };
  return { runtime, router };
}

describe("Cloudflare deployment boundaries", () => {
  it("passes only canonical public configuration to the build", () => {
    const { runtime, router } = exampleConfigs();
    runtime.vars.UNRELATED_VALUE = "not a build variable";
    const result = validateDeploymentConfigs(runtime, router);
    expect(result.origin).toBe("https://jobs.example.test");
    expect(result.buildVariables).toEqual({
      NEXT_PUBLIC_APP_URL: "https://jobs.example.test",
      WEBAUTHN_RP_NAME: "Synthetic Jobs",
      WEBAUTHN_RP_ID: "jobs.example.test",
      WEBAUTHN_ORIGIN: "https://jobs.example.test",
      MCP_ALLOWED_ORIGINS: "",
    });
  });

  it.each([
    ["different accounts", (runtime, router) => { router.account_id = "3".repeat(32); }],
    ["Paid CPU limits", (runtime) => { runtime.limits = { cpu_ms: 30000 }; }],
    ["database credentials", (runtime) => { runtime.vars.DATABASE_URL = "synthetic-secret"; }],
    ["changed WebAuthn origin", (runtime) => { runtime.vars.WEBAUTHN_ORIGIN = "https://other.example.test"; }],
    ["unrelated RP ID", (runtime) => { runtime.vars.WEBAUTHN_RP_ID = "other.example.test"; }],
    ["non-HTTPS canonical URL", (runtime) => { runtime.vars.NEXT_PUBLIC_APP_URL = "http://jobs.example.test"; }],
    ["missing Hyperdrive", (runtime) => { runtime.hyperdrive = []; }],
    ["missing revalidation queue", (runtime) => { runtime.durable_objects.bindings = runtime.durable_objects.bindings.filter((binding) => binding.name !== "NEXT_CACHE_DO_QUEUE"); }],
    ["wrong revalidation queue class", (runtime) => { runtime.durable_objects.bindings.find((binding) => binding.name === "NEXT_CACHE_DO_QUEUE").class_name = "UnrelatedQueue"; }],
    ["missing runtime assets binding", (runtime) => { delete runtime.assets.binding; }],
    ["missing router assets binding", (_runtime, router) => { delete router.assets.binding; }],
    ["wrong runtime assets binding", (runtime) => { runtime.assets.binding = "OTHER_ASSETS"; }],
    ["wrong router assets binding", (_runtime, router) => { router.assets.binding = "OTHER_ASSETS"; }],
    ["placeholder cache database", (runtime) => { runtime.d1_databases[0].database_id = "00000000-0000-0000-0000-000000000000"; }],
    ["runtime public routes", (runtime) => { runtime.routes = [{ pattern: "jobs.example.test/*" }]; }],
    ["wrong router target", (_runtime, router) => { router.durable_objects.bindings[0].script_name = "unrelated-worker"; }],
    ["wrong canonical route", (_runtime, router) => { router.routes[0].pattern = "other.example.test/*"; }],
  ])("rejects %s before publishing", (_name, mutate) => {
    const { runtime, router } = exampleConfigs();
    mutate(runtime, router);
    expect(() => validateDeploymentConfigs(runtime, router)).toThrow();
  });

  it("allows build migrations only against a disposable loopback Postgres database", () => {
    expect(() => assertDisposableBuildDatabase("postgres://synthetic:synthetic@127.0.0.1:5432/jobs_test")).not.toThrow();
    for (const value of ["postgres://synthetic@database.example.test/jobs_test", "postgres://synthetic@localhost/jobs_dev", "postgres://synthetic@localhost/production", "https://localhost/jobs_test", undefined]) {
      expect(() => assertDisposableBuildDatabase(value)).toThrow();
    }
  });

  it("redacts identifiers, private hostnames, and tokens from a failed command", () => {
    const { runtime, router } = exampleConfigs();
    const token = "synthetic-token-for-tests";
    const output = redactDeploymentOutput(`Error 10000 ${runtime.account_id} ${runtime.hyperdrive[0].id} jobs.example.test ${token}`, [runtime, router], { CLOUDFLARE_API_TOKEN: token });
    expect(output).toContain("Error 10000");
    expect(output).not.toContain(runtime.account_id);
    expect(output).not.toContain(runtime.hyperdrive[0].id);
    expect(output).not.toContain("jobs.example.test");
    expect(output).not.toContain(token);
  });

  it("stops on child command failures and sanitizes their diagnostics", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const env = { ...process.env, CLOUDFLARE_API_TOKEN: "synthetic-token-for-tests" };
    expect(() => runDeploymentCommand("Synthetic publish", process.execPath,
      ["-e", "console.error(process.env.CLOUDFLARE_API_TOKEN);process.exit(7)"], { env })).toThrow(/exit 7.*\n\n\[redacted\]/);
  });
});

describe("build-cache publication safety", () => {
  it("removes public data from fetch and page caches while retaining unrelated assets", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "isjobs-cache-test-"));
    temporaryDirectories.push(directory);
    await mkdir(path.join(directory, "__fetch"));
    await writeFile(path.join(directory, "__fetch", "jobs"), JSON.stringify({ tags: ["public-jobs"], data: "synthetic fixture" }));
    await writeFile(path.join(directory, "university"), JSON.stringify({ value: { tags: ["public-universities"] } }));
    await writeFile(path.join(directory, "page"), JSON.stringify({ meta: { headers: { "x-next-cache-tags": "other,public-jobs" } } }));
    const retained = JSON.stringify({ tags: [], data: "font asset" });
    await writeFile(path.join(directory, "font"), retained);
    expect(await removePublicBuildCache(directory)).toBe(3);
    expect(await readFile(path.join(directory, "font"), "utf8")).toBe(retained);
    await expect(readFile(path.join(directory, "__fetch", "jobs"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("fails closed on unrecognized cache data and symlinks", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "isjobs-cache-test-"));
    temporaryDirectories.push(directory);
    await writeFile(path.join(directory, "invalid"), "not JSON");
    await expect(removePublicBuildCache(directory)).rejects.toThrow("Invalid build cache entry");
    await rm(path.join(directory, "invalid"));
    await symlink("/does-not-exist", path.join(directory, "link"));
    await expect(removePublicBuildCache(directory)).rejects.toThrow("symlinks");
  });
});

describe("production smoke verification", () => {
  it("requires successful public responses and denied unauthenticated tracker access", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchMock = vi.fn(async (url) => new Response("synthetic", { status: url.pathname === "/api/v1/tracker/applications" ? 401 : 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(verifyCloudflareDeployment("https://jobs.example.test")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(5);
    fetchMock.mockImplementation(async () => new Response("synthetic", { status: 200 }));
    await expect(verifyCloudflareDeployment("https://jobs.example.test")).rejects.toThrow("HTTP 200");
  });

  it("rejects health still served by the rollback host", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("synthetic", { headers: { "x-vercel-id": "synthetic" } })));
    await expect(verifyCloudflareDeployment("https://jobs.example.test")).rejects.toThrow("previous host");
  });
});
