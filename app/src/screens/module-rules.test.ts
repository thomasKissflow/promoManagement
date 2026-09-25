// Spec §3 for screens: like ui/ and shell/, screens read only through the services hooks, the provider and the
// clock context, never the demo or Kissflow implementation, the seed or the presenter layer. Tests may use the seed.
// Also the RTL convention carried from 2A: logical utilities (ms-, pe-, start-, text-end…), never physical ones.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname);
const FORBIDDEN_IMPORT = /from\s+["'](?:@\/services\/demo|@\/services\/kissflow|@\/seed|@\/demo)(?:\/[^"']*)?["']/;
const PHYSICAL = /(?<![\w-])(?:-?(?:ml|mr|pl|pr|left|right)-[\w[.]|text-(?:left|right)(?![\w-])|rounded-[lr]-|border-[lr](?![\w-])|border-[lr]-)/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("screens module rules", () => {
  const files = sources(ROOT);
  it("finds the screen sources", () => {
    expect(files.length).toBeGreaterThan(5);
  });
  it("never import the demo or Kissflow implementation, the seed or the presenter layer", () => {
    expect(files.filter((f) => FORBIDDEN_IMPORT.test(readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f))).toEqual([]);
  });
  it("tells physical utilities from logical ones", () => {
    expect(['className="ml-2"', 'className="text-right"', 'className="pl-4 rounded-l-md"'].map((l) => PHYSICAL.test(l))).toEqual([true, true, true]);
    expect(['className="ms-2"', 'className="text-end"', 'className="ps-4 rounded-s-md"', 'className="divide-x"'].map((l) => PHYSICAL.test(l))).toEqual([false, false, false, false]);
  });
  it("use logical direction utilities only", () => {
    // Only class lists: ids such as "pr-halden" are data, not utilities.
    const bad = files.flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => [f, i + 1, line] as const)).filter(([, , line]) => /className|cn\(/.test(line) && PHYSICAL.test(line));
    expect(bad.map(([f, n]) => `${path.relative(ROOT, f)}:${n}`)).toEqual([]);
  });
});
