import { describe, expect, it } from "vitest";

// WCAG 2.x relative luminance contrast for the doc 03 palette pairs in use.
function lum(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe("palette contrast (WCAG AA 4.5:1 for normal text)", () => {
  const pairs: [string, string, string][] = [
    ["white on deep green", "#FFFFFF", "#12382C"],
    ["white on primary", "#FFFFFF", "#15803D"],
    ["graphite on surface", "#17212B", "#F5F7F6"],
    ["white on graphite", "#FFFFFF", "#17212B"],
    ["white on warning", "#FFFFFF", "#B45309"],
    ["white on error", "#FFFFFF", "#B91C1C"],
    ["error on white", "#B91C1C", "#FFFFFF"],
    ["primary on surface (links)", "#15803D", "#F5F7F6"],
  ];
  for (const [name, fg, bg] of pairs) {
    it(name, () => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5));
  }
});
