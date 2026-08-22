import { describe, expect, it } from "vitest";

import { appendVary, preferredPageType } from "@/lib/content-negotiation";

describe("preferredPageType", () => {
  it("defaults browsers and wildcard clients to HTML", () => {
    expect(preferredPageType(null)).toBe("text/html");
    expect(preferredPageType("*/*")).toBe("text/html");
    expect(preferredPageType("text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"))
      .toBe("text/html");
  });

  it("honors client order and quality values", () => {
    expect(preferredPageType("text/markdown, text/html;q=0.8")).toBe("text/markdown");
    expect(preferredPageType("text/markdown;q=0.5, text/html;q=0.9")).toBe("text/html");
    expect(preferredPageType("text/markdown, text/html")).toBe("text/markdown");
  });

  it("lets a specific rejection override a permissive wildcard", () => {
    expect(preferredPageType("text/html;q=0, text/markdown;q=0, */*;q=1")).toBeNull();
    expect(preferredPageType("text/markdown;q=0, text/html;q=0.5, */*;q=1"))
      .toBe("text/html");
  });

  it("returns null when neither representation is acceptable", () => {
    expect(preferredPageType("application/pdf")).toBeNull();
  });
});

describe("appendVary", () => {
  it("adds a missing token without discarding existing cache keys", () => {
    const headers = new Headers({ vary: "Accept-Encoding" });

    appendVary(headers, "Accept");
    appendVary(headers, "accept");

    expect(headers.get("vary")).toBe("Accept-Encoding, Accept");
  });
});
