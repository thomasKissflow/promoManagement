import { describe, expect, it } from "vitest";
import type { TradeActivity } from "@/domain/types";
import { act2, freshServices, mariam, SC } from "../shared/flows.testkit";
import { armReturnGate, editsFrom, formOf, proofDue, proofList, proofRecordView, recheckWith } from "./proof.logic";

const ME = "ps-rania";
const AT = "2026-09-24T09:00:00+04:00";

describe("proofRecordView · execution and proof per line", () => {
  it("0149 in execution, claimed through execution: per-line rules, the D56 cap and the gate before any claim", () => {
    const w = freshServices().debugWorld();
    const v = proofRecordView(w, "PRM-2026-0149", ME, AT);
    expect(v?.atExecution).toBe(true);
    expect(v?.via).toBe("execution");
    expect(v?.due).toMatchObject({ recorded: false, overdue: false, at: "2026-10-04T00:00:00+04:00", text: "Proof due in 9 days" });
    const l1 = v?.lines[0];
    expect(l1).toMatchObject({ lineId: "PRM-2026-0149-L1", rule: "sell_out", ruleLabel: "Sell-out in the window", refRequired: false });
    expect(l1?.cap.lifted).toBe(true);
    const display = v?.lines.find((l) => l.rule === "photo");
    expect(display?.cap.lifted).toBe(false);
    expect(v?.gate.issues).toEqual(["No line is claimed.", "At least one proof is needed.", "At least one customer invoice no. is needed."]);
    expect(v?.acting).toMatchObject({ personId: "ps-rania", self: true, holds: "Initiator and level 1 of record" });
  });

  it("Act 9: the proof captured at the shelf lands on the activity line it proves (verified, at the store, inside the window)", () => {
    const w = freshServices().debugWorld();
    const v = proofRecordView(w, "PRM-2026-0149", ME, AT);
    const photoLines = v?.lines.filter((l) => l.shelf !== null) ?? [];
    expect(v?.shelfCoverage).toEqual({ proven: 12, of: 14 });
    expect(photoLines.filter((l) => (l.shelf?.verified ?? 0) > 0)).toHaveLength(12);
    for (const l of photoLines) expect(l.shelf?.text).toMatch(l.shelf?.verified === 0 ? /^No verified shelf photo yet( · .+: .+)?$/ : /^\d+ verified shelf photos? · latest .+ by .+/);
    expect(v?.lines.filter((l) => l.rule !== "photo").every((l) => l.shelf === null)).toBe(true);
  });

  it("lists what is with the initiator: in execution with the proof due first, deduction-claimed ones said so", () => {
    const items = proofList(freshServices().debugWorld(), AT);
    expect(items.length).toBeGreaterThanOrEqual(6);
    expect(items.every((i) => i.due !== null)).toBe(true);
    expect([...items].sort((a, b) => (a.due?.at ?? "").localeCompare(b.due?.at ?? ""))).toEqual(items);
    expect(items.find((i) => i.id === SC)?.task).toBe("Claim the lines and attach proof");
  });

  it("form edits: only changed lines, amounts validated, the line claim projected at the line's rate", () => {
    const w = freshServices().debugWorld();
    const v = proofRecordView(w, "PRM-2026-0149", ME, AT);
    if (v === null) throw new Error("no view");
    const forms = Object.fromEntries(v.lines.map((l) => [l.lineId, formOf(l.claim)]));
    expect(editsFrom(v.lines, forms)).toEqual({ edits: [], errors: [] });
    const l3 = v.lines[2];
    forms[l3.lineId] = { invoiceNo: "PG-INV-9001", contractNo: "", gross: "10,500", proofRef: "" };
    forms[v.lines[3].lineId] = { invoiceNo: "", contractNo: "", gross: "-4", proofRef: "" };
    const e = editsFrom(v.lines, forms);
    expect(e.edits).toEqual([{ lineId: l3.lineId, customerInvoiceNo: "PG-INV-9001", contractNo: "", claimAmountGross: 10_500, proofRef: "" }]);
    expect(e.errors).toEqual([`${v.lines[3].item}: the claim is an amount of zero or more.`]);
  });

  it("proof due turns overdue after the end date plus the grace days", () => {
    const w = freshServices().debugWorld();
    const p = w.promotions.find((x) => x.id === "PRM-2026-0149") as TradeActivity;
    expect(proofDue(p, w, "2026-10-06T09:00:00+04:00")).toMatchObject({ overdue: true, text: "Proof overdue by 2 days" });
  });
});

describe("the initiator's rework arms", () => {
  it("Summer Chill in the proof rework: claimed through the deduction (read-only lines), the Worker's re-check holds until DSP-2026-031 resolves", async () => {
    const svc = freshServices();
    await act2(svc);
    await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet." });
    let v = proofRecordView(svc.debugWorld(), SC, ME, AT);
    expect(v?.via).toBe("deduction");
    expect(v?.atExecution).toBe(false);
    expect(v?.arms.map((a) => [a.code, a.label, a.recheck?.ready])).toEqual([["ACT.FIN_PROOF", "Proof rework", false]]);
    expect(v?.arms[0].acting).toMatchObject({ personId: "ps-rania", self: true });
    expect(v?.financeDecision).toBe("Insufficient proof + Send to posting");
    expect(proofList(svc.debugWorld(), AT).find((i) => i.id === SC)?.task).toBe("Proof rework");
    await svc.disputes.resolve("DSP-2026-031", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
    v = proofRecordView(svc.debugWorld(), SC, ME, AT);
    expect(v?.arms[0].recheck?.ready).toBe(true);
  });

  it("an execution-claimed proof rework re-checks the lines as they will stand after the edits", async () => {
    const svc = freshServices();
    const w0 = svc.debugWorld();
    const p0 = w0.promotions.find((x) => x.id === "PRM-2026-0149") as TradeActivity;
    const line = w0.promotionLines.find((l) => l.promotionId === p0.id && l.storeId !== null);
    if (line === undefined) throw new Error("no store line");
    // A claim without proof on a display line, in the proof arm.
    const w = { ...w0, promotions: w0.promotions.map((p) => (p.id === p0.id ? { ...p0, tradeActivity: { ...p0.tradeActivity, stageCode: "ACT.FIN_PROOF" as const, finance: { ...p0.tradeActivity.finance, openArms: ["ACT.FIN_PROOF" as const] } } } : p)) };
    const edits = [{ lineId: line.id, claimAmountGross: 1_000, customerInvoiceNo: "INV-1" }];
    const held = recheckWith(w, w.promotions.find((p) => p.id === p0.id) as TradeActivity, "ACT.FIN_PROOF", edits);
    expect(held.ready).toBe(false);
    expect(held.issues[0]).toMatch(/AED 1,000 claimed has no proof attached\.$/);
    const ok = recheckWith(w, w.promotions.find((p) => p.id === p0.id) as TradeActivity, "ACT.FIN_PROOF", [{ ...edits[0], proofRef: "photo-al-barsha.jpg" }]);
    expect(ok.ready).toBe(true);
  });
});

describe("armReturnGate (ui-7): the arm returns only on a re-check that ran and passed", () => {
  const ran = (decisions: Array<{ arm: string; ready: boolean; issues: string[] }>) => ({ report: { status: "ran" as const, summary: "Checked 1 line." }, decisions });
  it("passes on a ready decision for this arm", () => {
    expect(armReturnGate(ran([{ arm: "ACT.FIN_PROOF", ready: true, issues: [] }]), "ACT.FIN_PROOF", "Proof rework")).toEqual({ ok: true });
  });
  it("holds on a failing decision, on no decision, and on a stopped run", () => {
    expect(armReturnGate(ran([{ arm: "ACT.FIN_PROOF", ready: false, issues: ["DSP-2026-031 is still open."] }]), "ACT.FIN_PROOF", "Proof rework")).toEqual({ ok: false, issues: ["DSP-2026-031 is still open."] });
    expect(armReturnGate(ran([]), "ACT.FIN_PROOF", "Proof rework")).toEqual({ ok: false, issues: ["The Exception Queue Worker gave no decision on the Proof rework: it stays open."] });
    expect(armReturnGate({ report: { status: "failed", summary: "Stopped: network" }, decisions: [] }, "ACT.FIN_MD", "Master data")).toEqual({ ok: false, issues: ["Stopped: network"] });
  });
});
