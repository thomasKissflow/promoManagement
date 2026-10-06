import { describe, expect, it } from "vitest";
import { freshServices, SC, toPrincipalAcceptance } from "../shared/flows.testkit";
import { proofView, routeOptions } from "./proof.logic";

const ME = "ps-daniel";

describe("proofView · the principal's proof acceptance", () => {
  it("on the seed nothing of Halden's waits: no activity is at principal acceptance", () => {
    const v = proofView(freshServices().debugWorld(), "pr-halden", undefined, ME);
    expect(v.principalName).toBe("Halden Beverages");
    expect(v.waiting).toEqual([]);
    expect(v.selected).toBeNull();
  });

  it("after Act 3 Summer Chill waits on Halden: 444,200 posted over Round 1 (pre-rebase) and Round 2, the proof pack, the principal's documents only", async () => {
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    const v = proofView(svc.debugWorld(), "pr-halden", undefined, ME);
    expect(v.waiting.map((i) => [i.id, i.posted, i.cofundingPct])).toEqual([[SC, 444_200, 60]]);
    const s = v.selected;
    expect(s?.atAcceptance).toBe(true);
    expect(s?.posted).toBe(444_200);
    // The line claims follow the concession: when DSP-2026-031 resolves (24,000 recovered, Motor City answered with
    // Faisal's photo) Silicon Oasis and Al Qusais claim 0, so the lines read what posted, 444,200 (D88 closed in fix-1).
    // The two conceded stores claim nothing and are not listed: 3 product lines + 12 display stores (close-fixA, D112).
    expect(s?.claimed).toBe(444_200);
    expect(s?.lines.length).toBe(15);
    const storeOf = (id: string) => svc.debugWorld().promotionLines.find((l) => l.id === id)?.storeId;
    expect(s?.lines.filter((l) => ["st-pg-silicon-oasis", "st-pg-al-qusais"].includes(storeOf(l.lineId) ?? ""))).toEqual([]);
    expect(s?.documents.map((d) => [d.round, d.label, d.amount, d.preRebase])).toEqual([
      ["Round 1", "Customer credit note", 22_800, true], ["Round 1", "Principal debit note", expect.any(Number), true],
      ["Round 2 · attempt 2", "Customer credit note", 421_400, false], ["Round 2 · attempt 2", "Fund draw", 216_720, false]
    ]);
    // The distributor's own share and margin are not shown to the principal.
    expect(s?.documents.some((d) => d.label === "Distributor share" || d.label === "Margin adjustment")).toBe(false);
    expect(s?.acting).toMatchObject({ personId: "ps-daniel", self: true, holds: "Principal" });
    // story-05: every verified photo is in the pack (the screen shows nine and "Show all"). The testkit's Motor City reply
    // photo is "Display not yet checked", so it is not verified here (on the story's screen path it is: 12).
    expect(s?.photos.length).toBe(11);
  });

  it("shows where each dispute reason goes before it is sent (D59): level 3 for missing evidence, the initiator for pricing, Finance plus the extra approval for over-claims", async () => {
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    const w = svc.debugWorld();
    const p = w.promotions.find((x) => x.id === SC) as never;
    const r = Object.fromEntries(routeOptions(w, p).map((o) => [o.reason, o.goesTo]));
    expect(r.missing_evidence).toMatch(/^Reviewed by level 3 \(.+\), then back to you\. Reply due in \d+ days\.$/);
    expect(r.price_mismatch).toMatch(/^Reviewed by the initiator \(Rania Aziz\), then back to you/);
    expect(r.over_claim).toMatch(/^Reviewed by Commercial Finance, then the extra approval \(Tariq Al Mansoori\), then back to you/);
    expect(r.duplicate).toMatch(/^Reviewed by Commercial Finance, then back to you/);
  });

  it("after a dispute it moves to 'In dispute review'; after the response it waits again with the response shown", async () => {
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    await svc.tradeActivities.principalDispute(SC, { byPersonId: ME, reason: "price_mismatch", note: "The Apple 1.5L rate differs from the agreement." });
    let v = proofView(svc.debugWorld(), "pr-halden", SC, ME);
    expect(v.inDispute.map((i) => [i.id, i.stageLabel])).toEqual([[SC, "Principal dispute: initiator review"]]);
    expect(v.selected?.outcome?.text).toBe("Disputed (Pricing Issue): with Principal dispute: initiator review");
    await svc.tradeActivities.disputeRespond(SC, { byPersonId: "ps-rania", response: "The agreed rate is on the agreement, clause 3." });
    v = proofView(svc.debugWorld(), "pr-halden", SC, ME);
    expect(v.waiting.map((i) => i.id)).toEqual([SC]);
    expect(v.selected?.outcome?.response).toBe("The agreed rate is on the agreement, clause 3.");
  });
});
