import { describe, expect, it } from "vitest";
import { demoFactory } from "@/services/factories";
import { fastForwardToPrincipalDispute, sideKamMessage, SIDE_KAM_ACTIVITY } from "./sideTrip.logic";

describe("the KAM side trip's fast-forward (spec-09, T3.4-09)", () => {
  it("walks 0147 on its own steps to Halden's pricing dispute, routed to the initiator; a second press changes nothing", async () => {
    const svc = demoFactory().make();
    const o = await fastForwardToPrincipalDispute(svc);
    expect(o).toEqual({ kind: "ran", steps: ["Linked DF-CLM-0612 (M1)", "Linked DF-CLM-0615 (M1)", "Finance review: Send to posting", "Posting approved (Simulated ERP)", "ERP references returned (Simulated ERP)", "The principal disputed on pricing: routed to the initiator"] });
    const p = svc.debugWorld().promotions.find((x) => x.id === SIDE_KAM_ACTIVITY);
    expect(p?.tradeActivity).toMatchObject({ stageCode: "ACT.P_DISPUTE_INIT", acceptance: { outcome: "disputed", disputeReason: "price_mismatch" } });
    expect(sideKamMessage(o).text).toMatch(/^Chill Back to School: Linked DF-CLM-0612/);
    // The proof dispute is the principal's acceptance decision, not a second plan decision (recheck new-01).
    const { decisionsOfRecord } = await import("@/domain/engines/decisionRecord");
    const w = svc.debugWorld();
    const principal = decisionsOfRecord(p as NonNullable<typeof p>, w).filter((d) => d.step === "principal" || d.step === "acceptance").map((d) => [d.step, d.outcome]);
    expect(principal).toEqual([["principal", "approved"], ["acceptance", "disputed"]]);
    const again = await fastForwardToPrincipalDispute(svc);
    expect(again).toEqual({ kind: "there", stage: "ACT.P_DISPUTE_INIT" });
  });
});
