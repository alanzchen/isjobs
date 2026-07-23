import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({
  configured: true,
  deadlineOperations: [] as string[],
  error: undefined as Error | undefined,
}));

vi.mock("@/lib/db/client", () => ({
  executeQueryWithDeadline: (
    operation: string,
    createQuery: (sql: (strings: TemplateStringsArray) => Promise<unknown>) => PromiseLike<unknown>,
  ) => {
    database.deadlineOperations.push(operation);
    return createQuery(async () => {
      if (database.error) {
        throw database.error;
      }
      return [{ ready: 1 }];
    });
  },
  hasDatabaseUrl: () => database.configured,
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  beforeEach(() => {
    database.configured = true;
    database.deadlineOperations = [];
    database.error = undefined;
    vi.restoreAllMocks();
  });

  it("reports database readiness without caching", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(database.deadlineOperations).toEqual(["health.readiness"]);
  });

  it("fails closed when database configuration is absent", async () => {
    database.configured = false;

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ status: "unavailable" });
  });

  it("hides connection errors behind an operator reference", async () => {
    database.error = new Error("postgres://secret@internal.example/database");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toMatchObject({ status: "unavailable", reference: expect.any(String) });
    expect(JSON.stringify(body)).not.toContain("internal.example");
    expect(consoleError).toHaveBeenCalledOnce();
  });
});
