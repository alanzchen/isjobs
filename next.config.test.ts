import { describe, expect, it } from "vitest";

import nextConfig from "./next.config";

describe("Next configuration", () => {
  it("uses the replacement App Router scroll handler", () => {
    expect(nextConfig.experimental?.appNewScrollHandler).toBe(true);
  });
});
