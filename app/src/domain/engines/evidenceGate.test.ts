import { describe, expect, it } from "vitest";
import type { Evidence, Promotion } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { effectiveState, evidenceGate, executionStatus, isVerified, verifiedStoreIds } from "./evidenceGate";

const w = buildSeedWorld();
const promo = (id: string): Promotion => {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p;
};
const photo = (id: string): Evidence => {
  const e = w.evidence.find((x) => x.id === id);
  if (e === undefined) throw new Error(id);
  return structuredClone(e);
};

describe("verified evidence", () => {
  it("needs every check to pass, a checked photo and no geofence miss", () => {
    const e = photo("EV-2026-0142-al-barsha");
    expect(isVerified(e)).toBe(true);
    expect(isVerified({ ...e, geofence: "outside" })).toBe(false);
    expect(isVerified({ ...e, source: "pending" })).toBe(false);
    expect(isVerified(photo("EV-2026-0149-deira"))).toBe(false);
  });
  it("lets a human override decide the check it names", () => {
    const deira = photo("EV-2026-0149-deira");
    deira.override = { byId: "ps-rania", check: "price", state: "pass", note: "Tag fixed by 4 pm", at: "2026-09-24T16:00:00+04:00" };
    expect(effectiveState(deira, "price")).toBe("pass");
    expect(isVerified(deira)).toBe(true);
  });
  it("proves Summer Chill in 11 of 14 stores", () => {
    const v = verifiedStoreIds(w.evidence, promo("PRM-2026-0142"));
    expect(v.size).toBe(11);
    expect(["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"].some((s) => v.has(s))).toBe(false);
  });
});

describe("evidenceGate", () => {
  const sc = promo("PRM-2026-0142");
  const verified = verifiedStoreIds(w.evidence, sc);
  it("holds AED 36,000 for the 3 unproven Summer Chill stores and does not pass", () => {
    const g = evidenceGate({ proof: "photo", claimedAmount: 168_000, storeIds: sc.storeIds, verified, threshold: 0.9, hasProof: false });
    expect(g).toMatchObject({ perStoreAmount: 12_000, heldAmount: 36_000, provenAmount: 132_000, meetsThreshold: false, passed: false, state: "warn" });
    expect(g.blockedStoreIds).toEqual(["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"]);
    expect(g.coverage).toBeCloseTo(11 / 14, 10);
  });
  it("meets the 90% threshold at 13 of 14 stores yet still holds the missing store's share", () => {
    const g = evidenceGate({ proof: "photo", claimedAmount: 140_000, storeIds: sc.storeIds, verified: new Set(sc.storeIds.slice(0, 13)), threshold: 0.9, hasProof: false });
    expect(g).toMatchObject({ meetsThreshold: true, heldAmount: 10_000, passed: false, state: "warn" });
  });
  it("holds the blocked share with one rounding, so held and proven add up to the claim in fils", () => {
    const g = evidenceGate({ proof: "photo", claimedAmount: 100, storeIds: ["st-a", "st-b", "st-c"], verified: new Set(["st-a"]), threshold: 0.9, hasProof: false });
    expect([g.heldAmount, g.provenAmount, g.perStoreAmount]).toEqual([66.67, 33.33, 33.33]);
    expect(Math.round(g.heldAmount * 100) + Math.round(g.provenAmount * 100)).toBe(10_000);
    expect(g.coverage).toBe(1 / 3);
  });
  it("passes non-photo proof when it exists and holds the whole line when it does not", () => {
    expect(evidenceGate({ proof: "sell_out", claimedAmount: 99_400, storeIds: [], verified: new Set(), threshold: 0.9, hasProof: true })).toMatchObject({ passed: true, heldAmount: 0, state: "pass", coverage: 1 });
    expect(evidenceGate({ proof: "erp_invoice", claimedAmount: 28_000, storeIds: [], verified: new Set(), threshold: 0.9, hasProof: false })).toMatchObject({ passed: false, heldAmount: 28_000, state: "fail" });
    expect(evidenceGate({ proof: "photo", claimedAmount: 5_000, storeIds: [], verified: new Set(), threshold: 0.9, hasProof: false })).toMatchObject({ passed: false, heldAmount: 5_000, state: "fail" });
  });
});

describe("executionStatus", () => {
  it("writes the live status for Back to School Hair Care: 12 of 14 verified, 1 price issue, 1 not yet visited", () => {
    const s = executionStatus(promo("PRM-2026-0149"), w.evidence, w.storeVisits);
    expect(s.text).toBe("12 of 14 stores verified; 1 price issue; 1 store not yet visited");
    expect(s.issues).toEqual([{ storeId: "st-pg-deira", checks: ["price"] }]);
    expect(s.notVisitedStoreIds).toEqual(["st-pg-mirdif"]);
  });
  it("names missed visits for Summer Chill", () => {
    expect(executionStatus(promo("PRM-2026-0142"), w.evidence, w.storeVisits).text).toBe("11 of 14 stores verified; 3 visits missed");
  });
});
