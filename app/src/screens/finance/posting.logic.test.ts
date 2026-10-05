import { describe, expect, it } from "vitest";
import { arjun, freshServices, link0144, mariam, SC, toPostingApproval } from "../shared/flows.testkit";
import { omittedDocuments } from "../shared/postingDocs.logic";
import { currentSet, erpDelayText, erpMonitorView, postingView } from "./posting.logic";

const ME = "ps-arjun";
const AT = "2026-09-24T09:00:00+04:00";

describe("postingView · posting approval", () => {
  it("Summer Chill Round 2 attempt 2 parked at 421,400: credit note, fund draw 216,720, distributor share 160,533.34, margin 24,080 (N11)", async () => {
    const svc = freshServices();
    await toPostingApproval(svc);
    const v = postingView(svc.debugWorld(), undefined, ME, AT);
    expect(v.queue.map((q) => [q.id, q.gross, q.round, q.documents])).toEqual([[SC, 421_400, "Round 2 · attempt 2", 4]]);
    const s = v.selected;
    expect(s?.atApproval).toBe(true);
    expect(s?.financeDecision).toBe("Insufficient proof + Send to posting");
    expect(s?.set).toMatchObject({ round: "Round 2 · attempt 2", status: "parked", statusLabel: "Parked (Simulated ERP)", gross: 421_400, fundCheck: "Yes", method: "Fund draw", idempotencyKey: `${SC}:R2:A2:park`, omitted: null });
    expect(s?.set?.docs.map((d) => [d.label, d.amount])).toEqual([["Customer credit note", 421_400], ["Fund draw", 216_720], ["Distributor share", 160_533.34], ["Margin adjustment", 24_080]]);
    const cn = s?.set?.docs[0];
    expect(cn?.net).toBeCloseTo(401_333.34, 2);
    expect(cn?.tax).toBeCloseTo(20_066.66, 2);
    // The credit note's lines at their own rate (5% on every line).
    expect(cn?.lines.length).toBeGreaterThan(0);
    expect(cn?.lines.every((l) => l.ratePct === 5)).toBe(true);
    expect(s?.set?.erpNumbers).toMatch(/^CN-2026-\d{4} · SIM-FD-2026-\d{4} · SIM-DS-2026-\d{4} · SIM-MA-2026-\d{4}$/);
    expect(s?.acting).toMatchObject({ personId: "ps-arjun", self: true, holds: "Commercial Finance" });
    // Every round of the activity: Round 1 posted pre-rebase, the overnight Round 2 attempt 1 reversed by the rebase, attempt 2 parked.
    expect(s?.rounds.map((r) => [r.round, r.status, r.preRebase])).toEqual([["Round 1", "posted", true], ["Round 2", "reversed", true], ["Round 2 · attempt 2", "parked", false]]);
  });

  it("0144: two documents of 65,100, distributor share and margin omitted and said so", async () => {
    const svc = freshServices();
    await link0144(svc);
    await svc.tradeActivities.financeDecide("PRM-2026-0144", { by: mariam, decision: ["send_to_posting"] });
    const s = postingView(svc.debugWorld(), "PRM-2026-0144", ME, AT).selected;
    expect(s?.set?.docs.map((d) => [d.label, d.amount])).toEqual([["Customer credit note", 65_100], ["Principal debit note", 65_100]]);
    expect(s?.set?.omitted).toBe("Distributor share and margin adjustment are zero: not posted.");
    expect(s?.set?.round).toBe("Round 1 · attempt 3");
  });

  it("after approval the activity is at ERP posting and the set reads Posted (Simulated ERP) with the :post key", async () => {
    const svc = freshServices();
    await toPostingApproval(svc);
    await svc.tradeActivities.approvePosting(SC, { by: arjun });
    const w = svc.debugWorld();
    const v = postingView(w, SC, ME, AT);
    expect(v.queue).toEqual([]);
    expect(v.stats.awaitingErp).toBe(1);
    expect(v.selected?.atApproval).toBe(false);
    expect(v.selected?.set).toMatchObject({ status: "posted", statusLabel: "Posted (Simulated ERP)", idempotencyKey: `${SC}:R2:A2:post`, postedBy: "Arjun Menon" });
  });
});

describe("erpMonitorView · the ERP monitor", () => {
  it("on the seed: 8 pre-rebase rounds posted, the 6 overnight sets reversed before posting, nothing waiting", () => {
    const v = erpMonitorView(freshServices().debugWorld());
    expect(v.counts.posted.sets).toBe(8);
    expect(v.counts.reversed).toEqual({ sets: 6, value: 486_000 });
    expect(v.counts.parked.sets).toBe(0);
    expect(v.awaiting).toEqual([]);
    expect(v.rows.find((r) => r.setId === "STL-2026-0318")).toMatchObject({ status: "reversed", statusLabel: "Reversed before posting", erpNumbers: null, note: "Superseded by the rebase: cleared lines post at posting approval." });
    expect(v.rows.find((r) => r.setId === "STL-2026-0306")).toMatchObject({ status: "posted", preRebase: true, note: "Pre-rebase round" });
    expect(v.delay).toBe("Simulated ERP: the references come back on the next catch-up, when the Settler's watch completes ERP posting; Commercial Finance can complete it here.");
  });

  it("after Summer Chill posts: one activity waiting on the references; a send back instead reverses the parked set first (D67)", async () => {
    const svc = freshServices();
    await toPostingApproval(svc);
    const back = freshServices();
    await toPostingApproval(back);
    await svc.tradeActivities.approvePosting(SC, { by: arjun });
    const v = erpMonitorView(svc.debugWorld());
    expect(v.awaiting.map((a) => [a.activityId, a.postedBy])).toEqual([[SC, "Arjun Menon"]]);
    expect(v.awaiting[0].erpNumbers).toMatch(/^CN-2026-/);
    await back.tradeActivities.sendBack(SC, { byPersonId: "ps-arjun", note: "Recheck the margin rule", to: "ACT.FIN" });
    const w = back.debugWorld();
    const r = erpMonitorView(w).rows.find((x) => x.activityId === SC && x.round === "Round 2 · attempt 2");
    expect(r).toMatchObject({ status: "reversed", note: "Recheck the margin rule" });
    expect(currentSet(w, w.promotions.find((p) => p.id === SC) as never)?.postingSet.parkStatus).toBe("reversed");
  });

  it("says when the references come back for each delay policy", () => {
    expect(erpDelayText([{ key: "erp.postingDelay", value: "immediate" } as never])).toBe("Simulated ERP: the references come back at once when posting is approved.");
  });
});

describe("omittedDocuments", () => {
  it("names the zero documents in one sentence", () => {
    expect(omittedDocuments(["customer_credit_note", "principal_debit_note", "distributor_share", "margin_adjustment"])).toBeNull();
    expect(omittedDocuments(["customer_credit_note", "principal_fund_draw", "distributor_share"])).toBe("Margin adjustment is zero: not posted.");
    expect(omittedDocuments(["customer_credit_note"])).toBe("Principal recovery, distributor share and margin adjustment are zero: not posted.");
  });
});
