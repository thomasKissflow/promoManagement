import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = fileURLToPath(new URL(".", import.meta.url));
const sources = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(d, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(d, e.name)] : []));

const FORBIDDEN: Array<[RegExp, string]> = [
  [/\bwindow\.[a-z]/i, "window"],
  [/\blocalStorage\b/, "localStorage"],
  [/\bfetch\(/, "fetch"],
  [/Date\.now\(/, "Date.now"],
  [/Math\.random\(/, "Math.random"],
  [/new Date\(\)/, "new Date()"],
  [/from "@\/(services|seed|demo|shell|app)[/"]/, "a data, demo or UI implementation"],
  [/from "react/, "React"],
  [/^import (?!type )[^;]*from "@\/ui\//m, "a runtime import from ui/"]
];

describe("domain engines", () => {
  it("stay pure: no I/O, no clock, no randomness, no data or UI implementation (spec §3)", () => {
    const bad = sources(dir).flatMap((f) => FORBIDDEN.filter(([re]) => re.test(readFileSync(f, "utf8"))).map(([, what]) => `${relative(dir, f)} uses ${what}`));
    expect(bad).toEqual([]);
  });
  it("export every engine module from the index", () => {
    const index = readFileSync(join(dir, "index.ts"), "utf8");
    const modules = sources(dir).map((f) => `./${relative(dir, f).replace(/\.ts$/, "")}`).filter((m) => m !== "./index" && m !== "./common");
    expect(modules.filter((m) => !index.includes(`from "${m}"`))).toEqual([]);
  });
});
