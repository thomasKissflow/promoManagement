import { describe, expect, it } from "vitest";
import { caughtBeforePayment, claimCycleFromDecisions, evidenceCoverage, exceptionQueue, overClaimsByPartner, pooledReturns, reviewablePromotionIds, reviewedBeforeNext, upliftReview } from "@/domain/engines";
import { formatAed, formatPct } from "@/lib/format";
import { memoryStore } from "@/lib/storage";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { cockpitView, lastMonths } from "./cockpit.logic";

const NOW = DEMO_DESIGN_NOW;

describe("cockpitView", () => {
  const w = buildSeedWorld();
  const v = cockpitView(w, NOW, NOW);

  it("shows the four pilot metrics exactly as the 2C engines compute them", () => {
    const [cycle, evidence, caught, reviewed] = v.instruments;
    expect(v.instruments.map((i) => i.key)).toEqual(["cycle", "evidence", "caught", "reviewed"]);
    expect(cycle.value).toBe(`${claimCycleFromDecisions(w).averageDays?.toFixed(1)} days`);
    expect(cycle.value).toBe("4.2 days");
    expect(evidence.value).toBe(formatPct(evidenceCoverage(w).share, 1));
    expect(caught.value).toBe(formatAed(caughtBeforePayment(w).caught, { compact: true }));
    const share = reviewedBeforeNext(w, NOW).share;
    expect(reviewed.value).toBe(share === null ? "Nothing due" : formatPct(share));
  });
  it("tells Act 1's overnight agent story word for word", () => {
    expect(v.overnight.sentence).toBe("Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue");
  });
  it("answers 'which retailer over-claimed most' with Palmgate, drilling to the Summer Chill deduction", () => {
    const engine = overClaimsByPartner(w, { from: toDubaiIso(Date.parse(NOW) - 90 * DAY_MS), to: NOW });
    expect(v.overClaims.map((o) => [o.partnerId, o.amount])).toEqual(engine.filter((e) => e.amount > 0).map((e) => [e.partnerId, e.amount]));
    expect(v.overClaims[0]).toMatchObject({ name: "Palmgate Hypermarkets", topClaimId: "DN-PG-2291" });
  });
  it("ranks exceptions by value at risk: the 36,000 gate hold and the 22,800 duplicate, 58,800 in all", () => {
    expect(v.exceptions.map((x) => [x.claimLineId, x.valueAtRisk])).toEqual([["DN-PG-2291-L4", 36_000], ["DN-PG-2291-L5", 22_800]]);
    expect(v.exceptionValue).toBe(58_800);
    expect(v.exceptionCount).toBe(exceptionQueue(w).length);
  });
  it("puts leakage in the month each dispute was raised, and every mechanic's return from the uplift engine", () => {
    expect(v.leakage.map((m) => m.month)).toEqual(lastMonths(NOW, 6));
    expect(v.leakage.reduce((a, m) => a + m.amount, 0)).toBe(caughtBeforePayment(w).caught);
    const pooled = pooledReturns(reviewablePromotionIds(w, NOW).map((id) => upliftReview(w, id)));
    expect(v.mechanics.map((m) => m.mechanicId).sort()).toEqual([...pooled.keys()].sort());
    for (const m of v.mechanics) expect(m.casesPerThousand).toBe(pooled.get(m.mechanicId)?.casesPerThousand);
  });
  it("walks trade spend from planned to recovered and burns every envelope by brand owner", () => {
    expect(v.spend.map((s) => s.key)).toEqual(["planned", "committed", "claimed", "settled", "recovered"]);
    expect(v.spend[0].amount).toBeGreaterThanOrEqual(v.spend[1].amount);
    expect(v.envelopes.map((e) => e.name)).toEqual(["Halden Beverages", "Orchardline Snacks", "Verdalia Personal Care"]);
    expect(v.envelopes.every((e) => e.rows.length === 2)).toBe(true);
  });
  it("moves as soon as Act 2 raises its disputes: caught before payment grows by 58,800 and the queue clears", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const mariam = { kind: "human" as const, personId: "ps-mariam" };
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: mariam });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by: mariam, dispute: { reason: "missing_evidence", slaDays: 10 } });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
    const after = svc.debugWorld();
    const moved = cockpitView(after, NOW, NOW);
    expect(caughtBeforePayment(after).caught - caughtBeforePayment(w).caught).toBe(58_800);
    expect(moved.instruments[2].value).toBe(formatAed(caughtBeforePayment(after).caught, { compact: true }));
    expect(moved.exceptions).toEqual([]);
  });
});

describe("cockpitView, the presenter's fast-forward (Act 9, M9/D70)", () => {
  const w = buildSeedWorld();
  /** Act 9 moves the whole app's `asOf` into Ramadan Hydration's window; `realAsOf` stays on the design instant. */
  const FAST_FORWARDED = "2027-03-04T10:40:00+04:00";
  const v = cockpitView(w, FAST_FORWARDED, NOW);

  it("keeps overnight agent work on real time: still 6 deductions, 9 lines, AED 486,000 and 2 exceptions", () => {
    expect(v.overnight.sentence).toBe("Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue");
    expect([v.overnight.intakeClaims, v.overnight.clearedLines, v.overnight.clearedAmount, v.overnight.escalated]).toEqual([6, 9, 486_000, 2]);
  });
  it("keeps the 90-day over-claims on real time: still Palmgate 69,000, Souqline 6,000 and Dunefresh 3,400", () => {
    expect(v.overClaims.map((o) => [o.name, o.amount])).toEqual([
      ["Palmgate Hypermarkets", 69_000],
      ["Souqline Cash & Carry", 6_000],
      ["Dunefresh Supermarkets", 3_400]
    ]);
  });
  it("keeps leakage per month, and the reviewed-before-next pilot metric, on real time", () => {
    expect(v.leakage.map((m) => m.month)).toEqual(lastMonths(NOW, 6));
    expect(v.leakage.reduce((a, m) => a + m.amount, 0)).toBe(caughtBeforePayment(w).caught);
    const reviewed = v.instruments.find((i) => i.key === "reviewed");
    const share = reviewedBeforeNext(w, NOW).share;
    expect(reviewed?.value).toBe(share === null ? "Nothing due" : formatPct(share));
  });
});

describe("lastMonths", () => {
  it("counts back across a year end", () => {
    expect(lastMonths("2027-02-10T09:00:00+04:00", 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
});
