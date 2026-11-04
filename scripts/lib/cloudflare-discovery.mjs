import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseConfigFileTextToJson } from "typescript";

import { validateDeploymentConfigs } from "./cloudflare-deployment.mjs";

const apiBase = "https://api.cloudflare.com/client/v4";

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

async function readTemplate(directory, file) {
  const result = parseConfigFileTextToJson(file, await readFile(path.join(directory, file), "utf8"));
  requireCondition(!result.error && result.config, `Invalid source-controlled ${file}`);
  return result.config;
}

function overlayBindings(template, settings, accountId, routes) {
  requireCondition(Array.isArray(settings.bindings), "Worker settings did not include bindings");
  const config = {
    ...template,
    account_id: accountId,
    routes,
    keep_vars: true,
    vars: {},
    services: [],
    durable_objects: { bindings: [] },
    r2_buckets: [],
    d1_databases: [],
    hyperdrive: [],
    kv_namespaces: [],
  };
  for (const binding of settings.bindings) {
    const name = binding.name;
    requireCondition(typeof name === "string" && name.length > 0, "A deployed binding has no name");
    switch (binding.type) {
      case "assets":
        requireCondition(template.assets?.binding === name, "Deployed Assets binding differs from its template");
        break;
      case "plain_text":
        config.vars[name] = binding.text;
        break;
      case "json":
        try { config.vars[name] = JSON.parse(binding.json); }
        catch { throw new Error("A deployed JSON variable cannot be reconstructed safely"); }
        break;
      case "secret_text":
      case "secret_key":
        // Wrangler preserves these bindings; their values are never requested.
        break;
      case "service":
        config.services.push({ binding: name, service: binding.service,
          ...(binding.environment && binding.environment !== "production" ? { environment: binding.environment } : {}),
          ...(binding.entrypoint ? { entrypoint: binding.entrypoint } : {}) });
        break;
      case "durable_object_namespace":
        requireCondition(binding.class_name, "A Durable Object binding has no class name");
        config.durable_objects.bindings.push({ name, class_name: binding.class_name,
          ...(binding.script_name ? { script_name: binding.script_name } : {}),
          ...(binding.environment ? { environment: binding.environment } : {}) });
        break;
      case "hyperdrive":
        config.hyperdrive.push({ binding: name, id: binding.id });
        break;
      case "r2_bucket":
        config.r2_buckets.push({ binding: name, bucket_name: binding.bucket_name,
          ...(binding.jurisdiction ? { jurisdiction: binding.jurisdiction } : {}) });
        break;
      case "d1":
        config.d1_databases.push({ binding: name, database_id: binding.id ?? binding.database_id,
          database_name: template.d1_databases?.find((item) => item.binding === name)?.database_name ?? name });
        break;
      case "kv_namespace":
        config.kv_namespaces.push({ binding: name, id: binding.namespace_id });
        break;
      default:
        throw new Error("Unsupported deployed binding type; provide reviewed private configuration overrides");
    }
  }
  return config;
}

export async function discoverCloudflareConfigs({ token, canonicalOrigin, directory = process.cwd(), fetchImpl = fetch }) {
  requireCondition(typeof token === "string" && token.length > 0, "CLOUDFLARE_API_TOKEN is required for configuration discovery");
  let origin;
  try { origin = new URL(canonicalOrigin); } catch { throw new Error("CLOUDFLARE_CANONICAL_ORIGIN must be an HTTPS origin"); }
  requireCondition(origin.protocol === "https:" && origin.origin === canonicalOrigin, "CLOUDFLARE_CANONICAL_ORIGIN must be an HTTPS origin");
  const [runtimeTemplate, routerTemplate] = await Promise.all([
    readTemplate(directory, "wrangler.jsonc"), readTemplate(directory, "wrangler.router.jsonc"),
  ]);
  async function request(resource, label) {
    const response = await fetchImpl(`${apiBase}${resource}`, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    let body;
    try { body = await response.json(); } catch { throw new Error(`Cloudflare ${label} returned an invalid response`); }
    requireCondition(response.ok && body.success === true,
      `Cloudflare ${label} read failed (HTTP ${response.status}); discovery needs Zone Read and Workers Scripts Read or Edit`);
    return body;
  }
  const zones = await request(`/zones?${new URLSearchParams({ name: origin.hostname, status: "active", per_page: "50" })}`, "zone");
  requireCondition((zones.result_info?.total_pages ?? 1) <= 1 && Array.isArray(zones.result), "Canonical zone lookup is ambiguous");
  const matches = zones.result.filter((zone) => zone.name === origin.hostname && zone.status === "active");
  requireCondition(matches.length === 1, "Exactly one active canonical zone must be visible to the deployment token");
  const zone = matches[0];
  const accountId = zone.account?.id;
  requireCondition(/^[a-f0-9]{32}$/i.test(accountId ?? "") && /^[a-f0-9]{32}$/i.test(zone.id ?? ""), "Canonical zone has invalid account metadata");
  const [runtimeSettings, routerSettings, routeResponse, runtimeSubdomain, routerSubdomain] = await Promise.all([
    request(`/accounts/${accountId}/workers/scripts/${encodeURIComponent(runtimeTemplate.name)}/settings`, "runtime settings"),
    request(`/accounts/${accountId}/workers/scripts/${encodeURIComponent(routerTemplate.name)}/settings`, "router settings"),
    request(`/zones/${zone.id}/workers/routes`, "routes"),
    request(`/accounts/${accountId}/workers/scripts/${encodeURIComponent(runtimeTemplate.name)}/subdomain`, "runtime preview settings"),
    request(`/accounts/${accountId}/workers/scripts/${encodeURIComponent(routerTemplate.name)}/subdomain`, "router preview settings"),
  ]);
  const routes = routeResponse.result;
  requireCondition(Array.isArray(routes) && routes.some((route) => route.pattern === `${origin.hostname}/*`
    && route.script === routerTemplate.name), "Canonical route must already target the expected router Worker");
  const routesFor = (name) => routes.filter((route) => route.script === name)
    .map((route) => ({ pattern: route.pattern, zone_name: zone.name }));
  const runtime = overlayBindings(runtimeTemplate, runtimeSettings.result, accountId, routesFor(runtimeTemplate.name));
  const router = overlayBindings(routerTemplate, routerSettings.result, accountId, routesFor(routerTemplate.name));
  for (const [config, metadata] of [[runtime, runtimeSubdomain.result], [router, routerSubdomain.result]]) {
    requireCondition(typeof metadata?.enabled === "boolean", "Worker preview settings are unavailable");
    config.workers_dev = metadata.enabled;
    if (typeof metadata.previews_enabled === "boolean") config.preview_urls = metadata.previews_enabled;
  }
  const validated = validateDeploymentConfigs(runtime, router);
  requireCondition(validated.origin === canonicalOrigin, "Live runtime canonical origin does not match the selected zone");
  return { runtime, router };
}

export async function prepareCloudflareConfigs(options) {
  const { runtimeJson, routerJson, canonicalOrigin } = options;
  if (!runtimeJson && !routerJson) return discoverCloudflareConfigs(options);
  requireCondition(runtimeJson && routerJson, "Supply both private configuration overrides or neither");
  let runtime;
  let router;
  try { runtime = JSON.parse(runtimeJson); router = JSON.parse(routerJson); }
  catch { throw new Error("Both Cloudflare configuration overrides must contain valid JSON"); }
  const validated = validateDeploymentConfigs(runtime, router);
  requireCondition(!canonicalOrigin || validated.origin === canonicalOrigin, "Configuration override does not match the canonical origin");
  return { runtime, router };
}
