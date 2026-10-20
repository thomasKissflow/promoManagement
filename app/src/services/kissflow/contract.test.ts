// The kf:contract run rehearsed on the simulated Kissflow: every write once on [TEST] records, read back, the open
// [TEST] items rejected, and nothing of the run in the world the app reads afterwards.
import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { writeNames } from "../activity-suite";
import { contractWrites, endActivity, runContract } from "./contract";
import { createFakeKissflow } from "./fakeTransport";

describe("the kf:contract run, on the simulated Kissflow", () => {
  it("exercises every write once, reads each back, rejects what is left open and leaves nothing in the world (D22 applied)", async () => {
    expect(contractWrites()).toEqual(writeNames());
    const fake = createFakeKissflow({ d22Applied: true });
    fake.seedWorld(buildSeedWorld());
    const run = await runContract(fake, { offsetMs: 0, now: () => Date.parse(DEMO_DESIGN_NOW) });
    expect(run.results.filter((r) => r.outcome !== "ok").map((r) => `${r.write}: ${r.detail}`)).toEqual([]);
    expect(run.leakedIntoWorld).toEqual([]);
    // Rebase T2.3: on the trade-activity graph a never-submitted draft stays a draft, re-titled [RETIRED] (Kissflow ends a
    // draft only by deleting it); the [TEST] activities left in execution (P1 since fix-1, and A1) are cancelled through
    // the cancellation branch and rejected at Cancelled, the one step where Reject is shown (P7).
    expect(run.rejected.map((r) => r.replace(/PRM-\d{4}-\d{4}/, "PRM"))).toEqual([
      "PG Promotion PRM (cancelled from Execution and rejected at Cancelled)",
      "PG Promotion PRM: left as a [TEST] draft (Kissflow ends a draft only by deleting it)",
      "PG Promotion PRM (cancelled from Execution and rejected at Cancelled)",
      "PG Promotion PRM: left as a [TEST] draft (Kissflow ends a draft only by deleting it)"
    ]);
    expect(run.results.find((r) => r.write === "tradeActivities.approve (P10 step permissions)")?.detail).toMatch(/^refused at ACT\.L2: 400 KISSFLOW_ERROR_050313 .*Objective/);
    expect(fake.calls.every((c) => c.method !== ("DELETE" as never))).toBe(true);
    // P1 walked approval, the terms (accepted at the customer's acceptance step), readiness and execution on its own steps
    // (fix-1: no legacy advance), so the run ends it like A1: cancelled from Execution.
    const p1 = fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract promotion "));
    expect(p1).toMatchObject({ _status: "Rejected", Activity_Cancelled: "Yes", Terms_Accepted_On: expect.any(String) });
    // The agent's discarded draft stays a draft in Kissflow, re-titled [RETIRED], never deleted.
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[RETIRED] [TEST] Contract draft to discard"))).toMatchObject({ _status: "Draft" });
    // P3 is withdrawn by its initiator at its first approval step, with the note as { Note } (Reject is hidden there, P7).
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract promotion to reject"))).toMatchObject({ _status: "Withdrawn", _note: [{ Note: "[TEST] withdrawn by the contract run", Type: "withdraw" }] });
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract activity to withdraw"))).toMatchObject({ _status: "Withdrawn", _note: [{ Note: "[TEST] withdrawn by the contract run", Type: "withdraw" }] });
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract activity "))).toMatchObject({ _status: "Rejected", Activity_Cancelled: "Yes" });
    // Phase 3 (T3.3): A4 walks proof, the deduction link, finance review with parallel arms and re-approval, posting
    // approval (a write there refused, P10), ERP, the principal's routed dispute and acceptance, and review: Completed.
    const detail = (w: string) => run.results.find((r) => r.write === w)?.detail ?? "";
    expect(detail("tradeActivities.financeDecide")).toBe("open in parallel: ACT.FIN_MD + ACT.FIN_RET");
    expect(detail("tradeActivities.reapprove")).toMatch(/^re-approved ACT\.R/);
    expect(detail("tradeActivities.parkPosting (P10 at posting approval)")).toMatch(/^refused at ACT\.POST_APPR: 400 KISSFLOW_ERROR_050313 .*Finance_Comments/);
    expect(detail("tradeActivities.approvePosting")).toMatch(/Simulated ERP/);
    expect(detail("tradeActivities.disputeRespond")).toMatch(/back at ACT\.P_ACCEPT$/);
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract Phase 3 activity"))).toMatchObject({ _status: "Completed", Principal_Acceptance: "Accept", Finance_Decision: ["Insufficient proof", "Send to posting"] });
    expect(fake.rows("claim").find((r) => String(r.Claim_Reference).startsWith("[TEST]-DED-"))).toMatchObject({ _status: "Completed", Classification: "Matched", Link_Status: "Applied" });
    const set = fake.rows("settlement").find((r) => String(r.Settlement_Title).includes("[TEST]-DED-"));
    expect(set).toMatchObject({ Park_Status: "Posted", Settlement_Route: "Posting approval" });
    expect(fake.rows("postingLine").filter((r) => (r.Posting_Set as { _id?: string } | undefined)?._id === set?._id).length).toBeGreaterThan(0);
    // Phase 4 (T4.2): the revise (dates only, M1) went back to the first level of record and was re-approved; the M2 cancel
    // was applied by the holder, approved at level 3 and rejected at Cancelled with its reason; both requests Completed.
    expect(detail("tradeActivities.submitChange")).toMatch(/^M1: back to ACT\.L\d; re-approved .*; now at ACT\.APPROVED$/);
    expect(detail("tradeActivities.cancelDecide")).toMatch(/now at ACT\.CANCELLED$/);
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract Phase 4 activity"))).toMatchObject({ _status: "Rejected", Activity_Cancelled: "Yes", Revise_Requested: "No", Revision_Scope: "Dates only", Cancel_Phase: "Before start" });
    expect(fake.rows("changeRequest").filter((r) => String(r.Change_Title).includes("[TEST] Contract Phase 4 activity")).map((r) => [r.Change_Type, r.Apply_Mode, r._status])).toEqual([["Revise", "M1", "Completed"], ["Cancel", "M2", "Completed"]]);
    expect(fake.rows("claim").find((r) => String(r.Claim_Reference).startsWith("[TEST]-DED4-"))).toMatchObject({ _status: "Completed", Claim_Route: "Sales unit", Claimed_Amount: 200, Close_Outcome: ["Write-off"], Classification: "Partially claimed" });
    expect(fake.rows("promotion").find((r) => r.Origin === "Retroactive" && r.Claim_Source === "Deduction")).toMatchObject({ _current_step: "Finance review" });
    // Phase 5 (T5.2): the [TEST] agreement walked the chain (send-back, the principal's dispute and the resubmit) to Active,
    // was terminated, accrued for itself alone and expired; its settlement was reviewed, sent back, reviewed, posted, completed.
    expect(detail("agreements.principalDecide")).toBe("disputed to AGR.PRINCIPAL_RET; resubmitted, re-approved and approved: now at AGR.ACTIVE");
    expect(detail("agreements.runAccruer")).toMatch(/^2 accruals, REB-\d{4}-\d{4} at REB\.FIN; expired AGR-/);
    expect(detail("agreements.completeSettlement")).toBe("now at REB.DONE");
    expect(fake.rows("agreement").find((r) => String(r.Agreement_Title).startsWith("[TEST] Contract agreement"))).toMatchObject({ _current_step: "Expired", Terminated: "Yes", Principal_Decision: "Approve", Send_Back_Count: 1 });
    expect(fake.rows("rebateSettlement").find((r) => String(r.Settlement_Title).includes("[TEST] Contract agreement"))).toMatchObject({ _status: "Completed", Accrual_Count: 2 });
    expect(fake.rows("settlement").filter((r) => r.Source === "Rebate settlement" && String(r.Settlement_Title).includes(String(fake.rows("rebateSettlement").find((x) => String(x.Settlement_Title).includes("[TEST] Contract agreement"))?.Settlement_Reference))).map((r) => r.Park_Status)).toEqual(["Reversed", "Posted"]);
  });

  it("ends a [TEST] activity left at Customer acceptance: walks it on to a step where the Cancellation section is editable first (review finding 7)", async () => {
    const fake = createFakeKissflow({ d22Applied: true });
    fake.seedWorld(buildSeedWorld());
    const itemId = fake.idMap().byBusinessId.promotion.get("PRM-2026-0152") as string;
    const aiid = fake.idMap().activityInstance.get(itemId) as string;
    expect(fake.item("promotion", "PRM-2026-0152")?._current_step).toBe("Customer acceptance");
    expect(await endActivity(fake, itemId, aiid)).toBe("cancelled from Execution (walked on from Customer acceptance) and rejected at Cancelled");
    expect(fake.item("promotion", "PRM-2026-0152")).toMatchObject({ _status: "Rejected", Activity_Cancelled: "Yes" });
    expect(fake.calls.every((c) => c.method !== ("DELETE" as never))).toBe(true);
  });
});
