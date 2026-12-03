// WCAG 1.4.3, computed from the oklch tokens as written in globals.css.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");

function token(name: string): [number, number, number] {
  const found = new RegExp(
    `--color-${name}: oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`,
  ).exec(css);
  if (!found) throw new Error(`Missing token ${name}`);
  return [Number(found[1]), Number(found[2]), Number(found[3])];
}

function luminance(name: string): number {
  const [lightness, chroma, hue] = token(name);
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const red = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const green = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const blue = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const [high, low] = [luminance(first), luminance(second)].sort((x, y) => y - x);
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
}

const surfaces = ["surface", "raised", "sunken"];
const pairs = [
  ...["ink", "ink-muted", "ink-faint", "contradicted"].flatMap((text) =>
    surfaces.map((bg) => [text, bg] as const),
  ),
  ["raised", "ink"] as const,
  ...surfaces.map((bg) => ["accent", bg] as const),
  ["accent", "accent-bg"] as const,
  ["ink-muted", "accent-bg"] as const,
  ["raised", "accent"] as const,
  ["corroborated", "corroborated-bg"] as const,
  ["single", "single-bg"] as const,
  ["contradicted", "contradicted-bg"] as const,
];

describe("token contrast", () => {
  it.each(pairs)("%s on %s meets 4.5:1", (text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });
});
