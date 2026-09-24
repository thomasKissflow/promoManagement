import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseOklch } from "@/lib/contrast";

const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");

/** The oklch() custom properties declared inside the first block that follows `selector`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`Selector not found in tokens.css: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const vars: Record<string, string> = {};
  for (const m of css.slice(open + 1, close).matchAll(/--([\w-]+):\s*(oklch\([^)]*\))/g)) vars[m[1]!] = m[2]!;
  return vars;
}

const light = block(":root {");
const darkByPreference = block(':root:not([data-theme="light"])');
const darkForced = block(':root[data-theme="dark"]');

// [foreground, background, minimum ratio]. 7:1 for body ink, 4.5:1 for all other text, 3:1 for icons.
const PAIRS: Array<[string, string, number]> = [
  ["ink", "bg", 7],
  ["ink", "surface", 7],
  ["muted", "bg", 4.5],
  ["muted", "surface", 4.5],
  ["muted", "rail-light", 4.5],
  ["on-primary", "primary", 4.5],
  ["primary", "primary-soft", 4.5],
  ["primary", "bg", 4.5],
  ["proof", "proof-soft", 4.5],
  ["proof", "bg", 4.5],
  ["attention-ink", "attention-soft", 4.5],
  ["on-attention", "attention", 4.5],
  ["critical-ink", "critical-soft", 4.5],
  ["critical-ink", "bg", 4.5],
  ["ai", "ai-soft", 4.5],
  ["ai", "bg", 4.5],
  ["on-ai", "ai", 4.5],
  ["rail-ink", "rail", 7],
  ["rail-muted", "rail", 4.5],
  ["rail-ink", "rail-active", 7],
  ["rail-accent", "rail-active", 3],
  ["rail-accent", "rail", 3],
  ["primary", "bg", 3],
  ["primary", "surface", 3]
];

describe("design tokens", () => {
  it("keeps the two dark blocks identical", () => {
    expect(darkByPreference).toEqual(darkForced);
  });
  it("defines the same tokens in light and dark", () => {
    expect(Object.keys(darkForced).sort()).toEqual(Object.keys(light).sort());
  });
  for (const [mode, vars] of [["light", light], ["dark", darkForced]] as const) {
    for (const [fg, bg, min] of PAIRS) {
      it(`${mode}: ${fg} on ${bg} is at least ${min}:1`, () => {
        const f = vars[fg];
        const b = vars[bg];
        if (f === undefined || b === undefined) throw new Error(`Missing token ${fg} or ${bg} in ${mode}`);
        expect(contrastRatio(parseOklch(f), parseOklch(b))).toBeGreaterThanOrEqual(min);
      });
    }
  }
});
