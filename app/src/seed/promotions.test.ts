import { describe, expect, it } from "vitest";
import { COMMITTING_STATUSES, type Promotion } from "@/domain/types";
import { PROMOTION_STAGES } from "@/ui/signature/geometry";
import { DEMO_DESIGN_NOW } from "./constants";
import { skus } from "./masters";
import { envelopeRequests, supportEnvelopes } from "./money";
import { promotionLines, promotions } from "./promotions";

const byId = (id: string) => promotions.find((p) => p.id === id) as Promotion;
const linesOf = (id: string) => promotionLines.filter((l) => l.promotionId === id);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const spendBy = (id: string, mechanicId: string) => sum(linesOf(id).filter((l) => l.mechanicId === mechanicId).map((l) => l.plannedSpend));

describe("seed promotions", () => {
  it("has 24 promotions with unique ids covering every stage and closed", () => {
    expect(promotions).toHaveLength(24);
    expect(new Set(promotions.map((p) => p.id)).size).toBe(24);
    const stages = new Set(promotions.map((p) => p.stage));
    for (const s of PROMOTION_STAGES) expect(stages.has(s.key)).toBe(true);
    expect(stages.has("closed")).toBe(true);
  });
  it("keeps stage and status consistent", () => {
    for (const p of promotions) {
      if (p.status === "draft" || p.status === "sent_back") expect(["proposal", "budget", "build"]).toContain(p.stage);
      if (p.status === "pending_funds" || p.status === "pending_authority" || p.status === "rejected") expect(p.stage).toBe("approve");
      if (p.status === "approved") expect(["publish", "readiness", "execute", "claim", "settle", "review"]).toContain(p.stage);
      if (p.status === "closed") expect(p.stage).toBe("closed");
    }
  });
  it("keeps every line and header consistent with its plan", () => {
    for (const l of promotionLines) expect(l.plannedSpend).toBe(l.plannedQty * l.unitRate);
    for (const p of promotions) {
      expect(sum(linesOf(p.id).map((l) => l.plannedSpend))).toBe(p.plannedSpend);
      expect([...p.mechanicIds].sort()).toEqual([...new Set(linesOf(p.id).map((l) => l.mechanicId))].sort());
      for (const l of linesOf(p.id)) if (l.storeId !== null) expect(p.storeIds).toContain(l.storeId);
    }
    for (const l of promotionLines.filter((x) => x.mechanicId === "mech-foc")) expect(l.unitRate).toBe(skus.find((s) => s.id === l.skuId)?.unitCost);
  });
  it("reproduces Summer Chill: 420,000 = price-off 252,000 + display 14 × 12,000", () => {
    const sc = byId("PRM-2026-0142");
    expect(sc).toMatchObject({ name: "Summer Chill", principalId: "pr-halden", partnerId: "rp-palmgate", start: "2026-07-01T00:00:00+04:00", end: "2026-08-31T00:00:00+04:00", plannedSpend: 420_000 });
    expect(spendBy(sc.id, "mech-price-off")).toBe(252_000);
    const display = linesOf(sc.id).filter((l) => l.mechanicId === "mech-display");
    expect(display).toHaveLength(14);
    for (const l of display) expect(l.plannedSpend).toBe(12_000);
  });
  it("drafts Ramadan Hydration 2027 by agent: more display, smaller price-off, an iftar-bundle free-goods line", () => {
    const rh = byId("PRM-2027-0007");
    expect(rh).toMatchObject({ status: "draft", origin: "agent", plannedSpend: 610_000, envelopeId: "env-hal-fy27h1", partnerId: "rp-palmgate" });
    expect(spendBy(rh.id, "mech-display")).toBeGreaterThan(spendBy("PRM-2026-0142", "mech-display"));
    expect(spendBy(rh.id, "mech-price-off")).toBeLessThan(spendBy("PRM-2026-0142", "mech-price-off"));
    expect(spendBy(rh.id, "mech-foc")).toBe(160_000);
    expect(linesOf(rh.id).filter((l) => l.mechanicId === "mech-display" && l.targetQty === null)).toHaveLength(2);
  });
  it("takes the Halden FY27 H1 envelope from 1,720,000 committed to 2,330,000 of 2,400,000 (97%)", () => {
    const env = supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    const committed = sum(promotions.filter((p) => p.envelopeId === "env-hal-fy27h1" && COMMITTING_STATUSES.includes(p.status)).map((p) => p.plannedSpend));
    expect(env?.cap).toBe(2_400_000);
    expect(committed).toBe(1_720_000);
    expect(committed + byId("PRM-2027-0007").plannedSpend).toBe(2_330_000);
    expect(Math.round(((committed + 610_000) / 2_400_000) * 100)).toBe(97);
  });
  it("gives Palmgate a historical requested-vs-approved ratio of 1.18", () => {
    const decided = promotions.filter((p) => p.partnerId === "rp-palmgate" && (p.status === "approved" || p.status === "closed"));
    const ratio = sum(decided.map((p) => p.requestedSpend ?? 0)) / sum(decided.map((p) => p.plannedSpend));
    expect(ratio).toBeCloseTo(1.18, 6);
  });
  it("keeps windows inside envelopes and approvals in the past", () => {
    for (const p of promotions) {
      const env = supportEnvelopes.find((e) => e.id === p.envelopeId);
      expect(env?.brandIds).toContain(p.brandId);
      expect(Date.parse(p.start)).toBeGreaterThanOrEqual(Date.parse(env?.periodStart ?? ""));
      expect(Date.parse(p.end)).toBeLessThanOrEqual(Date.parse(env?.periodEnd ?? ""));
      if (p.submittedAt !== null) expect(Date.parse(p.submittedAt)).toBeGreaterThan(Date.parse(env?.approvedAt ?? ""));
      for (const a of p.approvals) expect(Date.parse(a.at)).toBeLessThan(Date.parse(DEMO_DESIGN_NOW));
      expect(Date.parse(p.createdAt)).toBeLessThan(Date.parse(DEMO_DESIGN_NOW));
    }
    expect(envelopeRequests.filter((r) => r.status === "approved")).toHaveLength(6);
  });
});
