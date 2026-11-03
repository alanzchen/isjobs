// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { ApplicationRuntime, routeToApplication, type RequestLifetime } from "./runtime";

describe("Cloudflare application runtime", () => {
  it("forwards the original request and streamed response without rewriting credentials", async () => {
    const request = new Request("https://example.test/sign-in", {
      method: "POST",
      headers: { cookie: "session=synthetic", "cf-connecting-ip": "192.0.2.1", "next-action": "synthetic-action" },
      body: "form-body",
    });
    const response = new Response("streamed", { headers: { "set-cookie": "session=synthetic-new; Secure; HttpOnly" } });
    const fetch = vi.fn().mockResolvedValue(response);
    const getByName = vi.fn().mockReturnValue({ fetch });
    expect(await routeToApplication(request, { ISJOBS_RUNTIME: { getByName } })).toBe(response);
    expect(getByName).toHaveBeenCalledWith("application");
    expect(fetch).toHaveBeenCalledExactlyOnceWith(request);
    expect(await request.text()).toBe("form-body");
  });

  it("isolates concurrent request contexts and retains their post-response work", async () => {
    const state = { waitUntil: vi.fn() };
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn() } };
    const contexts: RequestLifetime[] = [];
    let release!: () => void;
    const paused = new Promise<void>((resolve) => { release = resolve; });
    const application = {
      fetch: vi.fn(async (request: Request, _env: typeof env, ctx: RequestLifetime) => {
        contexts.push(ctx);
        ctx.waitUntil(paused);
        await paused;
        return new Response(new URL(request.url).pathname);
      }),
    };
    const runtime = new ApplicationRuntime(state, env, application);
    const first = runtime.fetch(new Request("https://example.test/first"));
    const second = runtime.fetch(new Request("https://example.test/second"));
    expect(contexts).toHaveLength(2);
    expect(contexts[0]).not.toBe(contexts[1]);
    expect(contexts[0]).not.toBe(state);
    expect(state.waitUntil).toHaveBeenCalledTimes(2);
    expect(state.waitUntil).toHaveBeenCalledWith(paused);
    release();
    expect(await (await first).text()).toBe("/first");
    expect(await (await second).text()).toBe("/second");
  });

  it("propagates a failed mutation without retrying it", async () => {
    const failure = new Error("database unavailable");
    const fetch = vi.fn().mockRejectedValue(failure);
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn().mockReturnValue({ fetch }) } };
    await expect(routeToApplication(new Request("https://example.test/api/jobs", { method: "POST" }), env)).rejects.toBe(failure);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
