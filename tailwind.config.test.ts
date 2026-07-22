import { describe, expect, it } from "vitest";

import config from "./tailwind.config";

describe("tailwind config", () => {
  it("dims a pending tracker card as soon as its animation starts", () => {
    expect(config.theme?.extend?.keyframes).toMatchObject({
      "tracker-card-pending": {
        "0%, 100%": { opacity: "0.65" },
        "50%": { opacity: "1" },
      },
    });
  });
});
