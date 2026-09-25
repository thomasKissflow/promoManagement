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
    expect(run.rejected).toEqual([]);
    expect(fake.calls.every((c) => c.method !== ("DELETE" as never))).toBe(true);
    const p1 = fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract promotion "));
    expect(p1).toMatchObject({ _status: "Completed" });
    // The agent's discarded draft ends Withdrawn in Kissflow (submitted, then withdrawn by its initiator), never deleted.
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract draft to discard"))).toMatchObject({ _status: "Withdrawn" });
    // The rejects carry their note as Kissflow's { Note }.
    expect(fake.rows("promotion").find((r) => String(r.Promotion_Title).startsWith("[TEST] Contract promotion to reject"))).toMatchObject({ _status: "Rejected", _note: [{ Note: "[TEST] rejected by the contract run", Type: "reject" }] });
  });
});
