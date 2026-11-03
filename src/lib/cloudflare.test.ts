import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ context: vi.fn() }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: mocks.context }));
import { databaseConnectionString } from "@/lib/cloudflare";
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
describe("database connection selection", () => {
  it("prefers the request's Hyperdrive binding", () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    mocks.context.mockReturnValue({ env: { HYPERDRIVE: { connectionString: "postgres://localhost/hyperdrive_test" } } });
    expect(databaseConnectionString()).toBe("postgres://localhost/hyperdrive_test");
  });
  it("uses DATABASE_URL outside Workers", () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    mocks.context.mockImplementation(() => { throw new Error("no request context"); });
    expect(databaseConnectionString()).toBe("postgres://localhost/isjobs_test");
  });
});
