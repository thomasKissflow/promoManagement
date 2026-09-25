import { describe, expect, it } from "vitest";
import { evidenceCoverage, reviewablePromotionIds } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { mechanicReturns } from "../shared/returns.logic";
import { overviewView } from "./overview.logic";

describe("overviewView", () => {
  const w = buildSeedWorld();
  const v = overviewView(w, DEMO_DESIGN_NOW, "pr-halden");
  it("shows Halden's two envelopes from its side: granted, committed, claimed from it, paid", () => {
    expect(v.envelopes.map((e) => [e.name, e.figures.cap])).toEqual([["Halden FY26 H2 Support", 1_800_000], ["Halden FY27 H1 Support", 2_400_000]]);
    const paid = w.paymentConfirmations.find((p) => p.claimPackId === "CP-2026-011")?.amount;
    expect(v.envelopes[0].figures).toMatchObject({ claimed: paid, settled: paid });
    expect(v.granted).toBe(4_200_000);
  });
  it("computes evidence coverage and returns only over Halden's own records", () => {
    expect(v.evidenceShare).toBe(evidenceCoverage({ ...w, claims: w.claims.filter((c) => c.principalId === "pr-halden") }).share);
    const ids = reviewablePromotionIds(w, DEMO_DESIGN_NOW).filter((id) => w.promotions.find((p) => p.id === id)?.principalId === "pr-halden");
    expect(v.returns).toEqual(mechanicReturns(w, ids));
    expect(v.mosaic.length).toBeGreaterThan(0);
    expect(v.mosaic.every((m) => w.promotions.find((p) => p.name === m.promotionName)?.principalId === "pr-halden")).toBe(true);
  });
  it("lists a submitted pack as awaiting confirmation, and counts it as claimed", async () => {
    expect(v.awaiting).toEqual([]);
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    await svc.claimPacks.submit("CP-2026-014", { byPersonId: "ps-mariam", amount: 300_200 });
    const after = overviewView(svc.debugWorld(), DEMO_DESIGN_NOW, "pr-halden");
    expect(after.awaiting.map((r) => r.pack.id)).toEqual(["CP-2026-014"]);
    expect(after.claimedFromYou - v.claimedFromYou).toBe(300_200);
  });
});
