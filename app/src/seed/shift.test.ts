import { describe, expect, it } from "vitest";
import { CANONICAL_ISO, DAY_MS } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "./constants";
import { integrityErrors } from "./integrity";
import { shiftWorld } from "./shift";
import { buildSeedWorld } from "./world";

const OFFSET = 30 * DAY_MS;

function pairs(a: unknown, b: unknown, out: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof a === "string" && typeof b === "string") {
    if (CANONICAL_ISO.test(a)) out.push([a, b]);
    else expect(b).toBe(a);
  } else if (Array.isArray(a) && Array.isArray(b)) a.forEach((x, i) => pairs(x, b[i], out));
  else if (a !== null && typeof a === "object" && b !== null && typeof b === "object") for (const k of Object.keys(a)) pairs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], out);
  else expect(b).toEqual(a);
  return out;
}

describe("shiftWorld", () => {
  const seed = buildSeedWorld();
  const shifted = shiftWorld(seed, OFFSET);

  it("moves every date by exactly the offset and leaves ids, names and numbers alone", () => {
    const dates = pairs(seed, shifted);
    expect(dates.length).toBeGreaterThan(4_000);
    for (const [before, after] of dates) expect(Date.parse(after) - Date.parse(before)).toBe(OFFSET);
    expect(shifted.promotions.find((p) => p.id === "PRM-2026-0142")?.start).toBe("2026-07-31T00:00:00+04:00");
  });
  it("keeps 'Summer Chill ended 24 days ago' true relative to the shifted now", () => {
    const gap = (endIso: string, nowIso: string) => Date.parse(nowIso) - Date.parse(endIso);
    const shiftedNow = shiftWorld(DEMO_DESIGN_NOW, OFFSET);
    const sc = (w: typeof seed) => w.promotions.find((p) => p.id === "PRM-2026-0142")?.end ?? "";
    expect(gap(sc(shifted), shiftedNow)).toBe(gap(sc(seed), DEMO_DESIGN_NOW));
    expect(gap(sc(seed), DEMO_DESIGN_NOW)).toBe(24 * DAY_MS + 9 * 3_600_000);
  });
  it("is pure and reversible", () => {
    expect(seed).toEqual(buildSeedWorld());
    expect(shiftWorld(shifted, -OFFSET)).toEqual(seed);
    expect(integrityErrors(shifted)).toEqual([]);
  });
});
