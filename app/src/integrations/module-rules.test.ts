// integrations/ sits beside the services: adapters read and write only through the Services contract, so the demo and
// the Kissflow implementations both serve them. They never import an implementation, the seed, the presenter layer or
// any UI. Tests may use the seed and the services factories.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL(".", import.meta.url));
const sources = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
const FORBIDDEN = /from\s+["']@\/(?:services\/demo|services\/kissflow|seed|demo|ui|shell|screens|app)(?:\/[^"']*)?["']/;

describe("integrations module rules", () => {
  it("find the adapter sources", () => {
    expect(sources(root).length).toBeGreaterThanOrEqual(3);
  });
  it("never import a services implementation, the seed, the presenter layer or the UI", () => {
    expect(sources(root).filter((f) => FORBIDDEN.test(readFileSync(f, "utf8"))).map((f) => relative(root, f))).toEqual([]);
  });
});
