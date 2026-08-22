import { describe, expect, it } from "vitest";

import { getSiteStructuredData, serializeStructuredData } from "@/lib/site-metadata";

describe("IS Jobs structured data", () => {
  it("identifies the organization, support route, public source, and searchable website", () => {
    const data = getSiteStructuredData("https://isjobs.test");

    expect(data["@graph"]).toEqual(expect.arrayContaining([
      expect.objectContaining({
        "@type": "Organization",
        name: "IS Jobs",
        url: "https://isjobs.test",
        contactPoint: expect.objectContaining({
          "@type": "ContactPoint",
          url: "https://isjobs.test/contact",
        }),
        sameAs: ["https://github.com/alanzchen/isjobs"],
      }),
      expect.objectContaining({
        "@type": "WebSite",
        name: "IS Jobs",
        potentialAction: expect.objectContaining({ "@type": "SearchAction" }),
      }),
    ]));
  });

  it("escapes markup-significant characters before embedding JSON-LD", () => {
    expect(serializeStructuredData({ value: "</script>" })).toBe(
      '{"value":"\\u003c/script>"}',
    );
  });
});
