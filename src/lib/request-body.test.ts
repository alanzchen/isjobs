// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { readRequestBody, RequestBodyTooLargeError } from "@/lib/request-body";

const encoder = new TextEncoder();

function streamedRequest(
  chunks: Uint8Array[],
  headers: Record<string, string> = {},
  cancel: UnderlyingSource<Uint8Array>["cancel"] = vi.fn(),
) {
  let chunksRead = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[chunksRead];
      if (chunk) {
        chunksRead += 1;
        controller.enqueue(chunk);
      } else {
        controller.close();
      }
    },
    cancel,
  }, { highWaterMark: 0 });
  const request = new Request("https://example.test/body", {
    method: "POST",
    headers,
    body,
    duplex: "half",
  } as RequestInit);
  return { request, chunksRead: () => chunksRead, cancel };
}

describe("bounded request body reading", () => {
  it.each([
    ["missing", {}],
    ["understated", { "content-length": "1" }],
    ["nonnumeric", { "content-length": "unknown" }],
  ])("stops and cancels an oversized stream with %s Content-Length", async (_name, headers) => {
    const source = streamedRequest([
      encoder.encode("abcd"),
      encoder.encode("e"),
      encoder.encode("unread remainder"),
    ], headers);

    await expect(readRequestBody(source.request, 4)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    expect(source.chunksRead()).toBe(2);
    expect(source.cancel).toHaveBeenCalledOnce();
  });

  it("rejects a declared oversized body without pulling it and cancels the source", async () => {
    const source = streamedRequest([encoder.encode("unread")], { "content-length": "5" });

    await expect(readRequestBody(source.request, 4)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    expect(source.chunksRead()).toBe(0);
    expect(source.cancel).toHaveBeenCalledOnce();
  });

  it("accepts a body exactly at the byte limit and decodes UTF-8 across chunk boundaries", async () => {
    const text = "a🙂界";
    const bytes = encoder.encode(text);
    const source = streamedRequest([
      bytes.slice(0, 3),
      bytes.slice(3, 6),
      bytes.slice(6),
    ]);

    await expect(readRequestBody(source.request, bytes.byteLength)).resolves.toBe(text);
    expect(source.cancel).not.toHaveBeenCalled();
  });

  it("enforces the limit in bytes rather than JavaScript characters", async () => {
    const source = streamedRequest([
      encoder.encode("🙂").slice(0, 2),
      encoder.encode("🙂").slice(2),
      encoder.encode("unread remainder"),
    ]);

    await expect(readRequestBody(source.request, "🙂".length)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    expect(source.cancel).toHaveBeenCalledOnce();
    expect(source.chunksRead()).toBe(2);
  });

  it("counts invalid UTF-8 by received bytes, preserving normal text replacement decoding", async () => {
    const source = streamedRequest([new Uint8Array([0xff])]);

    await expect(readRequestBody(source.request, 1)).resolves.toBe("�");
  });

  it("returns empty text for a request without a body", async () => {
    const request = new Request("https://example.test/body", { method: "POST" });

    await expect(readRequestBody(request, 4)).resolves.toBe("");
  });

  it("preserves a stream read failure", async () => {
    const failure = new Error("synthetic stream failure");
    const body = new ReadableStream<Uint8Array>({
      pull(controller) { controller.error(failure); },
    }, { highWaterMark: 0 });
    const request = new Request("https://example.test/body", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);

    await expect(readRequestBody(request, 4)).rejects.toBe(failure);
  });

  it.each(["rejects", "never settles"])("does not delay or replace the size error when cancellation %s", async (outcome) => {
    const cancel = vi.fn(() => outcome === "rejects"
      ? Promise.reject(new Error("synthetic cancellation failure"))
      : new Promise<void>(() => undefined));
    const source = streamedRequest([encoder.encode("oversized")], {}, cancel);

    await expect(readRequestBody(source.request, 4)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    expect(cancel).toHaveBeenCalledOnce();
  });
});
