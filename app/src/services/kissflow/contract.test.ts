// The kf:contract run rehearsed on the simulated Kissflow: every write once on [TEST] records, read back, the open
// [TEST] items rejected, and nothing of the run in the world the app reads afterwards.
import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { writeNames } from "../activity-suite";
import { contractWrites, runContract } from "./contract";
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
    // draft only by deleting it); the [TEST] activity left in execution is cancelled through the cancellation branch and
    // rejected at Cancelled, the one step where Reject is shown (P7).
    expect(run.rejected.map((r) => r.replace(/PRM-\d{4}-\d{4}/, "PRM"))).toEqual([
      "PG Promotion PRM: left as a [TEST] draft (Kissflow ends a draft only by deleting it)",
      "PG Promotion PRM (cancelled from Execution and rejected at Cancelled)",
      "PG Promotion PRM: left as a [TEST] draft (Kissflow ends a draft only by deleting it)"
    ]);
    expect(run.results.find((r) => r.write === "tradeActivities.approve (P10 step permissions)")?.detail).toMatch(/^refused at ACT\.L2: 400 KISSFLOW_ERROR_050313 .*Objective/);
    expect(fake.calls.every((c) => c.method !== ("DELETE" as never))).toBe(true);
    const p1 = fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract promotion "));
    expect(p1).toMatchObject({ _status: "Completed" });
    // The agent's discarded draft stays a draft in Kissflow, re-titled [RETIRED], never deleted.
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[RETIRED] [TEST] Contract draft to discard"))).toMatchObject({ _status: "Draft" });
    // A legacy reject at funds review is the initiator's withdraw on the trade-activity graph, with the note as { Note }.
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract promotion to reject"))).toMatchObject({ _status: "Withdrawn", _note: [{ Note: "[TEST] rejected by the contract run", Type: "withdraw" }] });
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract activity to withdraw"))).toMatchObject({ _status: "Withdrawn", _note: [{ Note: "[TEST] withdrawn by the contract run", Type: "withdraw" }] });
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract activity "))).toMatchObject({ _status: "Rejected", Activity_Cancelled: "Yes" });
  });
});
