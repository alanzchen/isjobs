// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { ApplicationRuntime, routeToApplication, type ApplicationRequestContext, type RequestLifetime } from "./runtime";

function lifetime() {
  const tasks: Promise<unknown>[] = [];
  return {
    waitUntil: vi.fn((task: Promise<unknown>) => {
      tasks.push(task);
      void task.catch(() => undefined);
    }),
    async settled() { await Promise.allSettled(tasks); },
  };
}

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

  it("serves a new hashed asset when an older router forwards an asset miss", async () => {
    const state = lifetime();
    const application = { fetch: vi.fn() };
    const assets = {
      fetch: vi.fn().mockResolvedValue(new Response("new-chunk", {
        headers: { "content-type": "application/javascript", "cache-control": "public, max-age=31536000, immutable" },
      })),
    };
    const namespace = { getByName: vi.fn() };
    const runtime = new ApplicationRuntime(state, { ISJOBS_RUNTIME: namespace, ASSETS: assets }, application);
    namespace.getByName.mockReturnValue({ fetch: (request: Request) => runtime.fetch(request) });
    const request = new Request("https://example.test/_next/static/chunks/new-hash.js");
    const response = await routeToApplication(request, { ISJOBS_RUNTIME: namespace });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/javascript");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await response.text()).toBe("new-chunk");
    expect(assets.fetch).toHaveBeenCalledExactlyOnceWith(request);
    expect(application.fetch).not.toHaveBeenCalled();
    await state.settled();
  });

  it.each([["HEAD", 200], ["GET", 304]])("preserves a bodyless %s asset response (%s)", async (method, status) => {
    const state = lifetime();
    const asset = new Response(null, { status, headers: { etag: '"synthetic-asset"' } });
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn() }, ASSETS: { fetch: vi.fn().mockResolvedValue(asset) } };
    const application = { fetch: vi.fn() };
    const runtime = new ApplicationRuntime(state, env, application);
    const response = await runtime.fetch(new Request("https://example.test/_next/static/chunks/new-hash.js", { method }));
    expect(response).toBe(asset);
    expect(response.body).toBeNull();
    expect(response.headers.get("etag")).toBe('"synthetic-asset"');
    expect(application.fetch).not.toHaveBeenCalled();
    await state.settled();
  });

  it("cancels a missing asset response and preserves Next's normal 404 handling", async () => {
    const state = lifetime();
    const cancel = vi.fn();
    const env = {
      ISJOBS_RUNTIME: { getByName: vi.fn() },
      ASSETS: { fetch: vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel }), { status: 404 })) },
    };
    const application = { fetch: vi.fn(async () => {
      expect(cancel).toHaveBeenCalledOnce();
      return new Response("application-not-found", { status: 404 });
    }) };
    const runtime = new ApplicationRuntime(state, env, application);
    const request = new Request("https://example.test/_next/static/missing.js");
    const response = await runtime.fetch(request);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("application-not-found");
    expect(application.fetch).toHaveBeenCalledOnce();
    expect(application.fetch.mock.calls[0]).toEqual([request, env, expect.any(Object)]);
    await state.settled();
  });

  it.each([
    ["GET", "/api/private"],
    ["POST", "/_next/static/chunks/new-hash.js"],
    ["GET", "/_next/static-other/new-hash.js"],
  ])("keeps %s %s on the application path", async (method, path) => {
    const state = lifetime();
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn() }, ASSETS: { fetch: vi.fn() } };
    const application = { fetch: vi.fn().mockResolvedValue(new Response("application")) };
    const runtime = new ApplicationRuntime(state, env, application);
    expect(await (await runtime.fetch(new Request(`https://example.test${path}`, { method }))).text()).toBe("application");
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
    expect(application.fetch).toHaveBeenCalledOnce();
    await state.settled();
  });

  it("keeps request resources until streaming and late background work both finish", async () => {
    const state = lifetime();
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn() } };
    const cleanup = vi.fn().mockResolvedValue(undefined);
    let context!: ApplicationRequestContext;
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    let releaseFirst!: () => void;
    let releaseLate!: () => void;
    const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const late = new Promise<void>((resolve) => { releaseLate = resolve; });
    const source = new ReadableStream<Uint8Array>({ start(stream) { controller = stream; } });
    const runtime = new ApplicationRuntime(state, env, {
      async fetch(_request, _env, ctx) {
        context = ctx;
        ctx.onRequestCleanup(cleanup);
        ctx.waitUntil(first.then(() => { ctx.waitUntil(late); }));
        const headers = new Headers();
        headers.append("set-cookie", "first=synthetic; HttpOnly; Secure");
        headers.append("set-cookie", "second=synthetic; HttpOnly; Secure");
        return new Response(source, { status: 201, statusText: "Created", headers });
      },
    });
    const response = await runtime.fetch(new Request("https://example.test/stream"));
    expect(response.status).toBe(201);
    expect(response.statusText).toBe("Created");
    expect(response.headers.getSetCookie()).toEqual([
      "first=synthetic; HttpOnly; Secure", "second=synthetic; HttpOnly; Secure",
    ]);
    controller.enqueue(new TextEncoder().encode("streamed"));
    expect(cleanup).not.toHaveBeenCalled();
    controller.close();
    expect(await response.text()).toBe("streamed");
    expect(cleanup).not.toHaveBeenCalled();
    releaseFirst();
    await first;
    await Promise.resolve();
    expect(cleanup).not.toHaveBeenCalled();
    // Work registered by an after-response task can still acquire resources.
    const lateCleanup = vi.fn().mockResolvedValue(undefined);
    context.onRequestCleanup(lateCleanup);
    releaseLate();
    await state.settled();
    expect(cleanup).toHaveBeenCalledOnce();
    expect(lateCleanup).toHaveBeenCalledOnce();
    expect(() => context.onRequestCleanup(cleanup)).toThrow(/already started/);
  });

  it.each([false, true])("propagates cancellation and still cleans up (cancel rejects: %s)", async (rejectCancel) => {
    const state = lifetime();
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn() } };
    const cleanup = vi.fn().mockResolvedValue(undefined);
    const cancelFailure = new Error("source cancellation failed");
    const cancel = vi.fn(async () => { if (rejectCancel) throw cancelFailure; });
    const runtime = new ApplicationRuntime(state, env, {
      async fetch(_request, _env, ctx) {
        ctx.onRequestCleanup(cleanup);
        return new Response(new ReadableStream({ cancel }));
      },
    });
    const response = await runtime.fetch(new Request("https://example.test/stream"));
    const reason = new Error("client disconnected");
    const canceled = response.body!.cancel(reason);
    if (rejectCancel) await expect(canceled).rejects.toBe(cancelFailure);
    else await canceled;
    await state.settled();
    expect(cancel).toHaveBeenCalledExactlyOnceWith(reason);
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it.each(["handler", "stream"])("cleans up after a %s failure without hiding the original error", async (source) => {
    const state = lifetime();
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn() } };
    const cleanup = vi.fn().mockResolvedValue(undefined);
    const failure = new Error("application failed");
    const runtime = new ApplicationRuntime(state, env, {
      async fetch(_request, _env, ctx) {
        ctx.onRequestCleanup(cleanup);
        if (source === "handler") throw failure;
        return new Response(new ReadableStream({ start(controller) { controller.error(failure); } }));
      },
    });
    const response = runtime.fetch(new Request("https://example.test/error"));
    if (source === "handler") await expect(response).rejects.toBe(failure);
    else await expect((await response).text()).rejects.toBe(failure);
    await state.settled();
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it("runs every cleanup for an empty response even when one callback throws synchronously", async () => {
    const state = lifetime();
    const env = { ISJOBS_RUNTIME: { getByName: vi.fn() } };
    let release!: () => void;
    const cleanup = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const original = new Response(null, { status: 204 });
    const runtime = new ApplicationRuntime(state, env, {
      async fetch(_request, _env, ctx) {
        ctx.onRequestCleanup(() => { throw new Error("cleanup failed"); });
        ctx.onRequestCleanup(cleanup);
        return original;
      },
    });
    expect(await runtime.fetch(new Request("https://example.test/empty"))).toBe(original);
    expect(cleanup).toHaveBeenCalledOnce();
    let done = false;
    const completed = state.settled().then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    release();
    await completed;
  });
});
