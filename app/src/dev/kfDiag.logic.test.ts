import { describe, expect, it } from "vitest";
import type { FlowLoad } from "@/services/kissflow/hydrate";
import { flowRows } from "./kfDiag.logic";

const plan = [
  { flow: "PG Principal", flowId: "PG_Principal_A00", rows: 3 },
  { flow: "PG Sell-Out", flowId: "PG_Sell_Out_A00", rows: 3744 },
  { flow: "PG Dispute", flowId: "PG_Dispute_A00", rows: 5 },
  { flow: "PG Claim", flowId: "PG_Claim_A00", rows: 12 }
];
const load = (flowId: string, state: FlowLoad["state"], rows: number, error: string | null = null): FlowLoad => ({ key: "principal", name: flowId, flowId, state, rows, ms: 10, error });

describe("/dev/kf flow rows", () => {
  it("compares rows read with the seeding plan, and says how they differ", () => {
    const rows = flowRows(plan, [load("PG_Principal_A00", "done", 3), load("PG_Sell_Out_A00", "cached", 1200), load("PG_Dispute_A00", "failed", 0, "403 PermissionDenied")]);
    expect(rows.map((r) => [r.flow, r.read, r.state, r.tone])).toEqual([
      ["PG Principal", 3, "matches the plan", "proof"],
      ["PG Sell-Out", 1200, "2544 not in Kissflow yet (this session's copy)", "attention"],
      ["PG Dispute", 0, "failed: 403 PermissionDenied", "critical"],
      ["PG Claim", null, "not read", null]
    ]);
  });
});
