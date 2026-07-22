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

  it("uses the replacement App Router scroll handler", async () => {
    const nextConfig = await loadNextConfig("development");

    expect(nextConfig.experimental?.appNewScrollHandler).toBe(true);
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
