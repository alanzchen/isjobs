import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getWebMcpModelContext,
  registerWebMcpTools,
  type WebMcpModelContext,
  type WebMcpTool,
} from "@/lib/webmcp";

const originalModelContext = Object.getOwnPropertyDescriptor(document, "modelContext");

afterEach(() => {
  if (originalModelContext) {
    Object.defineProperty(document, "modelContext", originalModelContext);
  } else {
    Reflect.deleteProperty(document, "modelContext");
  }
});

describe("WebMCP registration", () => {
  it("feature-detects supported and ordinary browsers", () => {
    expect(getWebMcpModelContext()).toBeUndefined();

    const context = { registerTool: vi.fn() } satisfies WebMcpModelContext;
    setModelContext(context);

    expect(getWebMcpModelContext()).toBe(context);
  });

  it("registers tools in order and aborts only successful registrations", async () => {
    const registered = new Map<string, WebMcpTool>();
    const context = {
      registerTool: vi.fn(async (
        tool: WebMcpTool,
        options?: { signal?: AbortSignal },
      ) => {
        if (tool.name === "broken") throw new Error("unsupported");
        registered.set(tool.name, tool);
        options?.signal?.addEventListener("abort", () => {
          registered.delete(tool.name);
        }, { once: true });
      }),
    } satisfies WebMcpModelContext;
    const onError = vi.fn();

    const cleanup = registerWebMcpTools(
      context,
      [makeTool("first"), makeTool("broken"), makeTool("last")],
      onError,
    );

    await waitFor(() => expect([...registered.keys()]).toEqual(["first", "last"]));
    expect(onError).toHaveBeenCalledWith("register", "broken", expect.any(Error));

    cleanup();
    await waitFor(() => expect(registered.size).toBe(0));
  });

  it("routes a register-only fallback proxy to the newest page handler", async () => {
    const registered = new Map<string, WebMcpTool>();
    const context = {
      registerTool: vi.fn(async (tool: WebMcpTool) => {
        if (registered.has(tool.name)) {
          throw new DOMException("Tool already registered", "InvalidStateError");
        }
        registered.set(tool.name, tool);
      }),
    } satisfies WebMcpModelContext;
    const firstCleanup = registerWebMcpTools(context, [
      makeTool("stable", () => "first page"),
    ]);
    await waitFor(() => expect(context.registerTool).toHaveBeenCalledOnce());
    const staleTool = registered.get("stable");
    expect(staleTool?.execute({})).toBe("first page");

    firstCleanup();
    expect(() => staleTool?.execute({})).toThrow(
      "This site tool is no longer available on the current page",
    );

    const onError = vi.fn();
    registerWebMcpTools(
      context,
      [makeTool("stable", () => "next page")],
      onError,
    );
    await waitFor(() => expect(context.registerTool).toHaveBeenCalledTimes(2));
    expect(registered.get("stable")?.execute({})).toBe("next page");
    expect(onError).not.toHaveBeenCalled();
  });
});

function setModelContext(context: WebMcpModelContext): void {
  Object.defineProperty(document, "modelContext", {
    configurable: true,
    value: context,
  });
}

function makeTool(name: string, execute: WebMcpTool["execute"] = () => null): WebMcpTool {
  return {
    name,
    description: `${name} description`,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute,
  };
}
