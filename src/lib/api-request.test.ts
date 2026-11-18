// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { readJsonBody } from "@/lib/api-request";

describe("REST JSON request bodies", () => {
  it.each([undefined, "1"])("cancels chunked oversized JSON with Content-Length %s", async (contentLength) => {
    let chunksRead = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksRead += 1;
        controller.enqueue(new Uint8Array(32 * 1024).fill(32));
      },
      cancel,
    }, { highWaterMark: 0 });
    const headers = new Headers({ "content-type": "application/json" });
    if (contentLength !== undefined) headers.set("content-length", contentLength);
    const request = new Request("https://example.test/api/jobs", {
      method: "POST", headers, body, duplex: "half",
    } as RequestInit);

    await expect(readJsonBody(request)).rejects.toMatchObject({ status: 413, code: "payload_too_large" });
    expect(chunksRead).toBe(5);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("accepts valid JSON exactly at the byte limit", async () => {
    const text = JSON.stringify({ value: "x".repeat(128 * 1024 - 12) });
    expect(new TextEncoder().encode(text)).toHaveLength(128 * 1024);
    const request = new Request("https://example.test/api/jobs", {
      method: "POST", headers: { "content-type": "application/json" }, body: text,
    });

    await expect(readJsonBody(request)).resolves.toEqual({ value: "x".repeat(128 * 1024 - 12) });
  });

  it("keeps malformed JSON and stream failures on the existing invalid_json response path", async () => {
    const headers = { "content-type": "application/json" };
    const malformed = new Request("https://example.test/api/jobs", { method: "POST", headers, body: "{" });
    await expect(readJsonBody(malformed)).rejects.toMatchObject({ status: 400, code: "invalid_json" });

    const failed = new Request("https://example.test/api/jobs", {
      method: "POST", headers,
      body: new ReadableStream({ start(controller) { controller.error(new Error("synthetic read failure")); } }),
      duplex: "half",
    } as RequestInit);
    await expect(readJsonBody(failed)).rejects.toMatchObject({ status: 400, code: "invalid_json" });
  });

  it("retains the unsupported-media-type response", async () => {
    const request = new Request("https://example.test/api/jobs", { method: "POST", body: "{}" });
    await expect(readJsonBody(request)).rejects.toMatchObject({ status: 415, code: "unsupported_media_type" });
  });
});
