// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { discoverCloudflareConfigs, prepareCloudflareConfigs } from "./cloudflare-discovery.mjs";

function mockCloudflare() {
  const accountId = "1".repeat(32);
  const zoneId = "2".repeat(32);
  const origin = "https://jobs.example.test";
  const vars = { NEXT_PUBLIC_APP_URL: origin, WEBAUTHN_ORIGIN: origin, WEBAUTHN_RP_ID: "jobs.example.test", WEBAUTHN_RP_NAME: "Synthetic Jobs", MCP_ALLOWED_ORIGINS: "" };
  const responses = {
    "/zones": { result: [{ id: zoneId, account: { id: accountId }, name: "jobs.example.test", status: "active" }], result_info: { total_pages: 1 } },
    [`/accounts/${accountId}/workers/scripts/isjobs/settings`]: { result: { bindings: [
      { name: "ASSETS", type: "assets" },
      { name: "HYPERDRIVE", type: "hyperdrive", id: "3".repeat(32) },
      { name: "ISJOBS_RUNTIME", type: "durable_object_namespace", class_name: "AppRuntime", namespace_id: "4".repeat(32) },
      { name: "NEXT_CACHE_DO_QUEUE", type: "durable_object_namespace", class_name: "DOQueueHandler", namespace_id: "5".repeat(32) },
      { name: "NEXT_INC_CACHE_R2_BUCKET", type: "r2_bucket", bucket_name: "synthetic-cache" },
      { name: "NEXT_TAG_CACHE_D1", type: "d1", id: "11111111-2222-3333-4444-555555555555" },
      { name: "WORKER_SELF_REFERENCE", type: "service", service: "isjobs-router", environment: "production" },
      ...Object.entries(vars).map(([name, text]) => ({ name, text, type: "plain_text" })),
    ] } },
    [`/accounts/${accountId}/workers/scripts/isjobs-router/settings`]: { result: { bindings: [
      { name: "ASSETS", type: "assets" },
      { name: "ISJOBS_RUNTIME", type: "durable_object_namespace", class_name: "AppRuntime", script_name: "isjobs", namespace_id: "4".repeat(32) },
    ] } },
    [`/accounts/${accountId}/workers/scripts/isjobs/subdomain`]: { result: { enabled: true, previews_enabled: false } },
    [`/accounts/${accountId}/workers/scripts/isjobs-router/subdomain`]: { result: { enabled: true, previews_enabled: false } },
    [`/zones/${zoneId}/workers/routes`]: { result: [
      { pattern: "jobs.example.test/*", script: "isjobs-router" },
      { pattern: "jobs.example.test/csv*", script: "other-worker" },
    ] },
  };
  const fetchImpl = vi.fn(async (url, options) => {
    expect(options.headers.Authorization).toBe("Bearer synthetic-test-token");
    const key = new URL(url).pathname.replace(/^\/client\/v4/, "");
    if (!responses[key]) throw new Error("Unexpected API read");
    return Response.json({ success: true, ...responses[key] });
  });
  return { responses, fetchImpl, options: { token: "synthetic-test-token", canonicalOrigin: origin, fetchImpl }, runtime: responses[`/accounts/${accountId}/workers/scripts/isjobs/settings`].result };
}

describe("protected Cloudflare configuration discovery", () => {
  it("recovers existing bindings without changing local Durable Objects, routing, or template migrations", async () => {
    const { options, fetchImpl } = mockCloudflare();
    const { runtime, router } = await discoverCloudflareConfigs(options);
    expect(runtime.account_id).toBe("1".repeat(32));
    expect(runtime.main).toBe("cloudflare/worker.ts");
    expect(runtime.migrations).toEqual([
      { tag: "v1", new_sqlite_classes: ["DOQueueHandler"] },
      { tag: "v2", new_sqlite_classes: ["AppRuntime"] },
    ]);
    expect(runtime.durable_objects.bindings).toContainEqual({ name: "ISJOBS_RUNTIME", class_name: "AppRuntime" });
    expect(runtime.services).toEqual([{ binding: "WORKER_SELF_REFERENCE", service: "isjobs-router" }]);
    expect(runtime.routes).toEqual([]);
    expect(router.routes).toEqual([{ pattern: "jobs.example.test/*", zone_name: "jobs.example.test" }]);
    expect(router.durable_objects.bindings).toEqual([{ name: "ISJOBS_RUNTIME", class_name: "AppRuntime", script_name: "isjobs" }]);
    expect(runtime.workers_dev).toBe(true);
    expect(router.preview_urls).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(6);
    expect(fetchImpl.mock.calls.every(([url]) => !url.endsWith("/scripts/isjobs"))).toBe(true);
  });

  it("retains additional plain/JSON variables and known bindings without reading secret values", async () => {
    const { options, runtime: live } = mockCloudflare();
    live.bindings.push(
      { name: "EXTRA", type: "plain_text", text: "synthetic-value" },
      { name: "FLAGS", type: "json", json: '{"enabled":true}' },
      { name: "EXTRA_KV", type: "kv_namespace", namespace_id: "6".repeat(32) },
      { name: "PRIVATE_SECRET", type: "secret_text", text: "must-not-copy" },
    );
    const { runtime } = await discoverCloudflareConfigs(options);
    expect(runtime.vars.EXTRA).toBe("synthetic-value");
    expect(runtime.vars.FLAGS).toEqual({ enabled: true });
    expect(runtime.kv_namespaces).toEqual([{ binding: "EXTRA_KV", id: "6".repeat(32) }]);
    expect(JSON.stringify(runtime)).not.toContain("must-not-copy");
    expect(runtime.keep_vars).toBe(true);
  });

  it("fails before selecting an ambiguous account", async () => {
    const { options, responses, fetchImpl } = mockCloudflare();
    responses["/zones"].result.push({ ...responses["/zones"].result[0], account: { id: "7".repeat(32) } });
    await expect(discoverCloudflareConfigs(options)).rejects.toThrow("Exactly one active canonical zone");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each(["wrong route", "wrong origin", "unsupported binding"])("rejects %s rather than changing an unrelated deployment", async (condition) => {
    const { options, responses, runtime } = mockCloudflare();
    if (condition === "wrong route") Object.values(responses).find((response) => Array.isArray(response.result) && response.result[0]?.pattern).result[0].script = "other-worker";
    if (condition === "wrong origin") runtime.bindings.find((binding) => binding.name === "NEXT_PUBLIC_APP_URL").text = "https://other.example.test";
    if (condition === "unsupported binding") runtime.bindings.push({ name: "UNKNOWN", type: "unsupported" });
    await expect(discoverCloudflareConfigs(options)).rejects.toThrow();
  });

  it("reports missing token permissions without exposing the API response", async () => {
    const { options } = mockCloudflare();
    options.fetchImpl = vi.fn(async () => Response.json({ success: false, errors: [{ message: "private-account-detail" }] }, { status: 403 }));
    await expect(discoverCloudflareConfigs(options)).rejects.toThrow("Zone Read and Workers Scripts Read or Edit");
    await expect(discoverCloudflareConfigs(options)).rejects.not.toThrow("private-account-detail");
  });

  it("accepts two reviewed overrides without API access and rejects partial overrides", async () => {
    const { options } = mockCloudflare();
    const configs = await discoverCloudflareConfigs(options);
    const fetchImpl = vi.fn();
    await expect(prepareCloudflareConfigs({ runtimeJson: JSON.stringify(configs.runtime), routerJson: JSON.stringify(configs.router), canonicalOrigin: options.canonicalOrigin, fetchImpl })).resolves.toEqual(configs);
    expect(fetchImpl).not.toHaveBeenCalled();
    await expect(prepareCloudflareConfigs({ runtimeJson: JSON.stringify(configs.runtime), fetchImpl })).rejects.toThrow("both private configuration overrides");
  });
});
