// The agent runtime reads and writes only through the Services contract (spec §3), so the Kissflow implementation serves
// it unchanged: it never imports the demo implementation, the seed, the presenter layer or any UI. Tests may use the seed.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL(".", import.meta.url));
const sources = readdirSync(root).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)).map((f) => join(root, f));
const FORBIDDEN = /from\s+["']@\/(?:services\/demo|seed|demo|ui|shell|screens)(?:\/[^"']*)?["']/;

describe("agents module rules", () => {
  it("find the runtime sources", () => {
    expect(sources.length).toBeGreaterThanOrEqual(4);
  });
  it("never import the demo implementation, the seed, the presenter layer or the UI", () => {
    expect(sources.filter((f) => FORBIDDEN.test(readFileSync(f, "utf8"))).map((f) => relative(root, f))).toEqual([]);
  });
});
