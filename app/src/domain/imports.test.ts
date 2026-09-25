// domain/ is the bottom layer: it imports only from domain/ itself, plus the pure date maths in lib/time
// (plan 2C's engines use it). Test files are exempt (they read fixtures and the file system).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL(".", import.meta.url));
const sources = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
const ALLOWED = [/^\.\.?\//, /^@\/domain(\/|$)/, /^@\/lib\/time$/];

describe("domain module boundary", () => {
  it("imports nothing from ui/, app/, services/, seed/ or any other layer", () => {
    const bad = sources(root).flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+"([^"]+)"/g)].map((m) => m[1]).filter((spec) => !ALLOWED.some((re) => re.test(spec))).map((spec) => `${relative(root, f)} imports ${spec}`)
    );
    expect(bad).toEqual([]);
  });
});
