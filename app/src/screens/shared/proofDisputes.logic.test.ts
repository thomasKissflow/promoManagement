import { describe, expect, it } from "vitest";
import { freshServices, SC, toPrincipalAcceptance } from "./flows.testkit";
import { proofDisputes, PROOF_DISPUTE_STAGES } from "./proofDisputes.logic";

describe("proofDisputes · principal disputes under review (D59)", () => {
  it("an over-claim goes to Finance, then the extra approval at level 4 of record (Tariq), each with its holder and next step", async () => {
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    await svc.tradeActivities.principalDispute(SC, { byPersonId: "ps-daniel", reason: "over_claim", note: "Price-off claimed above plan." });
    let w = svc.debugWorld();
    const fin = proofDisputes(w, ["ACT.P_DISPUTE"], "ps-arjun");
    expect(fin.map((d) => [d.activity.id, d.stageLabel, d.reason, d.route, d.extra, d.note])).toEqual([[SC, "Principal dispute: finance review", "Over-claim vs Plan", "Finance", true, "Price-off claimed above plan."]]);
    expect(fin[0].acting).toMatchObject({ personId: "ps-arjun", self: true });
    expect(fin[0].next).toBe("Then the extra approval (Principal dispute: extra approval), then back to the principal.");
    expect(fin[0].dueAt).not.toBeNull();
    await svc.tradeActivities.disputeRespond(SC, { byPersonId: "ps-arjun", response: "Volume above plan within tolerance." });
    w = svc.debugWorld();
    const extra = proofDisputes(w, ["ACT.P_DISPUTE_EXTRA"], "ps-tariq");
    expect(extra.map((d) => [d.stage, d.holders])).toEqual([["ACT.P_DISPUTE_EXTRA", "Tariq Al Mansoori (dispute extra approver (level 4))"]]);
    expect(extra[0].next).toBe("Then back to the principal, who accepts or disputes again.");
    expect(proofDisputes(w, PROOF_DISPUTE_STAGES, "ps-tariq")).toHaveLength(1);
  });

  it("missing evidence goes to level 3: the directory's level 3 for the scope, acted for in this session with the demo note (D30)", async () => {
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    await svc.tradeActivities.principalDispute(SC, { byPersonId: "ps-daniel", reason: "missing_evidence", note: "Two display stores have no photo." });
    const [d] = proofDisputes(svc.debugWorld(), ["ACT.P_DISPUTE_L3"], "ps-tariq");
    expect(d.route).toBe("Level 3");
    expect(d.acting?.self).toBe(false);
    expect(d.acting?.note).toMatch(/D30/);
  });
});
