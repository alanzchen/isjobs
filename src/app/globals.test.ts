import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

describe("global control contrast", () => {
  it("keeps input boundaries at least 3:1 against page and card surfaces", () => {
    const lightInput = token(":root", "input");
    const darkInput = token(".dark", "input");
    const lightBackground = token(":root", "background");
    const lightCard = token(":root", "card");
    const darkBackground = token(".dark", "background");
    const darkCard = token(".dark", "card");

    expect(contrast(lightInput, lightBackground)).toBeGreaterThanOrEqual(3);
    expect(contrast(lightInput, lightCard)).toBeGreaterThanOrEqual(3);
    expect(contrast(darkInput, darkBackground)).toBeGreaterThanOrEqual(3);
    expect(contrast(darkInput, darkCard)).toBeGreaterThanOrEqual(3);
  });
});

function token(scope: ":root" | ".dark", name: string): [number, number, number] {
  const block = css.match(new RegExp(`\\${scope}\\s*\\{([\\s\\S]*?)\\}`))?.[1];
  const value = block?.match(
    new RegExp(
      `--${name}:\\s*(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)%\\s+(\\d+(?:\\.\\d+)?)%`,
    ),
  );
  if (!value) throw new Error(`Missing --${name} in ${scope}`);
  return [Number(value[1]), Number(value[2]), Number(value[3])];
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const first = luminance(hslToRgb(...a));
  const second = luminance(hslToRgb(...b));
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const saturation = s / 100;
  const lightness = l / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs((h / 60) % 2 - 1));
  const offset = lightness - chroma / 2;
  const [r, g, b] =
    h < 60
      ? [chroma, x, 0]
      : h < 120
        ? [x, chroma, 0]
        : h < 180
          ? [0, chroma, x]
          : h < 240
            ? [0, x, chroma]
            : h < 300
              ? [x, 0, chroma]
              : [chroma, 0, x];
  return [r + offset, g + offset, b + offset];
}

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
