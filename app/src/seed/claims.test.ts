import { describe, expect, it } from "vitest";
import { DISPUTE_STATUSES, type ClaimLine } from "@/domain/types";
import { claimLines, claims, matchResults } from "./claims";
import { evidence } from "./execution";
import { promotionLines } from "./promotions";
import { claimPacks, creditNotes, disputes, paymentConfirmations, settlements } from "./settlements";

const line = (id: string) => claimLines.find((l) => l.id === id) as ClaimLine;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const OVERNIGHT_FROM = Date.parse("2026-09-23T18:00:00+04:00");
const DESIGN_NOW = Date.parse("2026-09-24T09:00:00+04:00");

describe("seed claims", () => {
  it("reads DN-PG-2291 as AED 468,200 in five lines", () => {
    const dn = claims.find((c) => c.id === "DN-PG-2291");
    const lines = claimLines.filter((l) => l.claimId === "DN-PG-2291");
    expect(dn).toMatchObject({ partnerId: "rp-palmgate", promotionId: "PRM-2026-0142", documentTotal: 468_200, language: "en+ar", status: "open" });
    expect(lines).toHaveLength(5);
    expect(sum(lines.map((l) => l.claimedAmount))).toBe(468_200);
  });
  it("has three price-off lines worth 277,400, accepted in full and settled straight through", () => {
    const priceOff = ["DN-PG-2291-L1", "DN-PG-2291-L2", "DN-PG-2291-L3"].map(line);
    expect(sum(priceOff.map((l) => l.claimedAmount))).toBe(277_400);
    for (const l of priceOff) expect(l.acceptedAmount).toBe(l.claimedAmount);
    const stl = settlements.find((s) => s.claimId === "DN-PG-2291");
    expect(stl).toMatchObject({ amount: 277_400, approvedBy: { kind: "agent", agent: "straight_through_settler" } });
    for (const l of priceOff) {
      const rate = promotionLines.find((p) => l.promotionLineIds.includes(p.id))?.unitRate ?? 0;
      expect(l.claimedQty * rate).toBe(l.claimedAmount);
    }
  });
  it("blocks 3 of 14 display stores (AED 36,000) and flags a 22,800 duplicate of DN-PG-2244: 58,800 disputable", () => {
    const display = line("DN-PG-2291-L4");
    expect(display).toMatchObject({ claimedAmount: 168_000, acceptedAmount: 0 });
    expect(display.storeIds).toHaveLength(14);
    const proven = new Set(evidence.filter((e) => e.promotionId === "PRM-2026-0142" && e.verdicts.every((v) => v.state === "pass")).map((e) => e.storeId));
    const blocked = display.storeIds.filter((s) => !proven.has(s));
    expect(blocked.sort()).toEqual(["st-pg-al-qusais", "st-pg-motor-city", "st-pg-silicon-oasis"]);
    expect(blocked.length * (display.claimedAmount / display.storeIds.length)).toBe(36_000);
    const dup = line("DN-PG-2291-L5");
    const original = line("DN-PG-2244-L1");
    expect(matchResults.find((m) => m.claimLineId === dup.id)?.duplicateOfLineId).toBe(original.id);
    expect([dup.retailerRef, dup.skuId, dup.claimedQty, dup.claimedAmount, dup.periodStart]).toEqual([original.retailerRef, original.skuId, original.claimedQty, original.claimedAmount, original.periodStart]);
    expect(36_000 + dup.claimedAmount).toBe(58_800);
  });
  it("shows the overnight work: 6 deductions read, 9 lines settled for AED 486,000, 2 escalated", () => {
    const overnight = claims.filter((c) => Date.parse(c.receivedAt) >= OVERNIGHT_FROM && Date.parse(c.receivedAt) < DESIGN_NOW);
    expect(overnight).toHaveLength(6);
    const bySettler = settlements.filter((s) => s.approvedBy.kind === "agent" && Date.parse(s.approvedAt) >= OVERNIGHT_FROM && Date.parse(s.approvedAt) < DESIGN_NOW);
    expect(sum(bySettler.map((s) => s.allocations.length))).toBe(9);
    expect(sum(bySettler.map((s) => s.amount))).toBe(486_000);
    const escalated = matchResults.filter((m) => m.agentDecision === "escalated" && overnight.some((c) => m.claimLineId.startsWith(c.id)));
    expect(escalated.map((m) => m.claimLineId)).toEqual(["DN-PG-2291-L4", "DN-PG-2291-L5"]);
  });
  it("keeps line decisions, settlements and credit notes consistent", () => {
    for (const l of claimLines) {
      expect(l.acceptedAmount + l.disputedAmount + l.recoveredAmount + l.writtenOffAmount).toBeLessThanOrEqual(l.claimedAmount);
      const settled = sum(settlements.flatMap((s) => s.allocations).filter((a) => a.lineId === l.id).map((a) => a.amount));
      expect(settled).toBeLessThanOrEqual(l.acceptedAmount);
    }
    for (const s of settlements) {
      expect(s.amount).toBe(sum(s.allocations.map((a) => a.amount)));
      expect(creditNotes.find((c) => c.id === s.creditNoteId)?.amount).toBe(s.amount);
    }
    for (const c of claims) {
      const lines = claimLines.filter((l) => l.claimId === c.id);
      const done = lines.every((l) => l.claimedAmount === l.acceptedAmount + l.recoveredAmount + l.writtenOffAmount && l.disputedAmount === 0);
      expect(c.status === "closed").toBe(done);
      expect(c.documentTotal).toBe(sum(lines.map((l) => l.claimedAmount)));
    }
    expect(matchResults).toHaveLength(claimLines.length);
  });
  it("fills every dispute board column, with open amounts matching their lines and one SLA already breached", () => {
    expect(new Set(disputes.map((d) => d.status))).toEqual(new Set(DISPUTE_STATUSES));
    for (const d of disputes.filter((x) => x.claimLineId !== null && (x.status === "raised" || x.status === "with_retailer" || x.status === "responded"))) expect(line(d.claimLineId as string).disputedAmount).toBe(d.amount);
    const breached = disputes.find((d) => d.id === "DSP-2026-027");
    expect(Date.parse(breached?.slaDueAt ?? "")).toBeLessThan(DESIGN_NOW);
  });
  it("has four claim packs; the Summer Chill pack is an agent draft and the paid pack has its payment", () => {
    expect(claimPacks.map((p) => p.status)).toEqual(["paid", "confirmed", "disputed", "draft"]);
    const draft = claimPacks.find((p) => p.id === "CP-2026-014");
    expect(draft).toMatchObject({ amount: null, draftedBy: { kind: "agent", agent: "principal_reporter" }, promotionIds: ["PRM-2026-0142"] });
    expect(paymentConfirmations[0].amount).toBe(claimPacks[0].amount);
    expect(claimPacks[0].amount).toBe(176_600);
  });
});
