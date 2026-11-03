// @vitest-environment node
import { readFile } from "node:fs/promises";

import { afterEach, describe, expect, it, vi } from "vitest";

async function loadNextConfig(nodeEnv: "development" | "production") {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.resetModules();
  return (await import("./next.config")).default;
}

async function loadContentSecurityPolicy(nodeEnv: "development" | "production") {
  const nextConfig = await loadNextConfig(nodeEnv);
  const headerGroups = await nextConfig.headers?.();
  const contentSecurityPolicy = headerGroups
    ?.flatMap((group) => group.headers)
    .find((header) => header.key === "Content-Security-Policy")?.value;

  expect(contentSecurityPolicy).toBeDefined();
  return contentSecurityPolicy;
}

describe("Next configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("allows the React development runtime to evaluate source maps", async () => {
    expect(await loadContentSecurityPolicy("development")).toContain("'unsafe-eval'");
  });

  it("does not allow unsafe evaluation in production", async () => {
    expect(await loadContentSecurityPolicy("production")).not.toContain("'unsafe-eval'");
  });

  it("keeps Workers Assets security headers equal to the production Next headers", async () => {
    const nextConfig = await loadNextConfig("production");
    const groups = await nextConfig.headers?.();
    const nextHeaders = Object.fromEntries(
      groups!.find((group) => group.source === "/(.*)")!.headers.map(({ key, value }) => [key.toLowerCase(), value]),
    );
    const assetRules = await readFile(new URL("./public/_headers", import.meta.url), "utf8");
    const allAssetsRule = assetRules.split(/^\/\*\s*$/m)[1];
    expect(allAssetsRule).toBeDefined();
    const assetHeaders = Object.fromEntries(allAssetsRule.trim().split("\n").map((line) => {
      const separator = line.indexOf(":");
      return [line.slice(0, separator).trim().toLowerCase(), line.slice(separator + 1).trim()];
    }));
    expect(assetHeaders).toEqual(nextHeaders);
  });

  it("disables Cache Components to avoid partial prerender resume failures", async () => {
    const nextConfig = await loadNextConfig("production");

    expect(nextConfig.cacheComponents).toBe(false);
  });

  it("uses Next.js bot defaults so browser navigations receive HTML", async () => {
    const nextConfig = await loadNextConfig("production");

    expect(nextConfig.htmlLimitedBots).toBeUndefined();
  });
});
