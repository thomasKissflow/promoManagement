import { describe, expect, it } from "vitest";
import { CANONICAL_ISO, DAY_MS, shiftIso } from "@/lib/time";
import { rebateAccruerPlan } from "@/domain/engines";
import type { World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "./constants";
import { integrityErrors } from "./integrity";
import { shiftMonthsIso, shiftWorld } from "./shift";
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

  it("moves every date by exactly the offset and leaves ids, names and numbers alone (rebate period data aside, D144)", () => {
    const PERIOD: Array<keyof World> = ["agreements", "rebateAccruals", "rebateSettlements", "erpInvoices"];
    const rest = Object.fromEntries(Object.entries(seed).filter(([k]) => !PERIOD.includes(k as keyof World)));
    const dates = pairs(rest, Object.fromEntries(Object.entries(shifted).filter(([k]) => !PERIOD.includes(k as keyof World))));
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
    expect(shiftWorld(shifted, -OFFSET, OFFSET)).toEqual(seed);
    expect(integrityErrors(shifted)).toEqual([]);
  });
});

describe("shiftWorld moves the rebate periods by calendar months (D144)", () => {
  it("keeps a month's last day the last day", () => {
    expect(shiftMonthsIso("2026-08-31T00:00:00+04:00", 1)).toBe("2026-09-30T00:00:00+04:00");
    expect(shiftMonthsIso("2026-09-30T00:00:00+04:00", -1)).toBe("2026-08-31T00:00:00+04:00");
    expect(shiftMonthsIso("2026-11-01T07:05:00+04:00", 3)).toBe("2027-02-01T07:05:00+04:00");
  });
  // 1 Oct, today's 20 Oct, 5 Nov and 2 Mar: the seeded months stay the three before now, Dunefresh's two ended months fall due with the design figures.
  for (const days of [0, 7, 26, 42, 159]) {
    it(`${days} day(s) after the design date`, () => {
      const seed = buildSeedWorld();
      const w = shiftWorld(seed, days * DAY_MS);
      const now = shiftIso(DEMO_DESIGN_NOW, days * DAY_MS);
      const month = (k: number) => shiftMonthsIso(`${now.slice(0, 7)}-01T00:00:00+04:00`, k).slice(0, 7);
      expect(integrityErrors(w)).toEqual([]);
      expect(shiftWorld(w, -days * DAY_MS, days * DAY_MS)).toEqual(seed);
      expect(w.rebateSettlements.map((x) => [x.periodKey, x.settlementKey.endsWith(x.periodKey), x.periodStart.slice(0, 7), Date.parse(x.createdAt) <= Date.parse(now)])).toEqual(
        [-3, -2, -1].map((k) => [month(k), true, month(k), true])
      );
      expect(new Set(w.rebateAccruals.map((r) => r.periodKey))).toEqual(new Set([month(-3), month(-2), month(-1)]));
      const dun = w.agreements.find((a) => a.id === "AGR-HAL-DUN-001");
      expect([dun?.start.slice(0, 10), Date.parse(dun?.stageEnteredAt ?? "") <= Date.parse(now)]).toEqual([`${month(-2)}-01`, true]);
      // The catch-up on load finds nothing; Dunefresh, once Active, falls due for the two months before now with the design figures.
      expect(rebateAccruerPlan(w, now).settlements).toEqual([]);
      const active = { ...w, agreements: w.agreements.map((a) => (a.id === "AGR-HAL-DUN-001" ? { ...a, stageCode: "AGR.ACTIVE" as const } : a)) };
      const plan = rebateAccruerPlan(active, now);
      expect(plan.settlements.map((x) => [x.periodKey, x.accruals.filter((r) => r.basis === "sales").map((r) => r.amountBase)])).toEqual([
        [month(-2), [11_962.28, 0]],
        [month(-1), [0, 28_876.68]]
      ]);
    });
  }
});
