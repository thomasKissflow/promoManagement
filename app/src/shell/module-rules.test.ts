// Spec §3 for the shell and the UI kit, the presenter's guided demo included: they read through the services hooks, the
// provider and the clock context, never the demo or Kissflow implementation, the seed or the demo clock module. Tests may.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "..");
const FORBIDDEN_IMPORT = /from\s+["'](?:@\/services\/demo|@\/services\/kissflow|@\/seed|@\/demo)(?:\/[^"']*)?["']/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("shell and ui module rules", () => {
  const files = [...sources(path.join(SRC, "shell")), ...sources(path.join(SRC, "ui"))];
  it("finds the sources, the guided demo among them", () => {
    expect(files.some((f) => f.endsWith("GuidedDemo.tsx"))).toBe(true);
  });
  it("never import the demo or Kissflow implementation, the seed or the demo clock module", () => {
    expect(files.filter((f) => FORBIDDEN_IMPORT.test(readFileSync(f, "utf8"))).map((f) => path.relative(SRC, f))).toEqual([]);
  });
});
