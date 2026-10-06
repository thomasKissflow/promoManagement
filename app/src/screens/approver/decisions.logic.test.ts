import { beforeAll, describe, expect, it } from "vitest";
import type { Actor, World } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { authorityDecisionsBy } from "@/domain/engines";
import { averageAuthorityDecisionDays, decisionQueue, decisionsView, illustrativeBrief } from "./decisions.logic";
import { approveThrough } from "@/services/approvals.testkit";

const NOW = DEMO_DESIGN_NOW;
const RH = "PRM-2027-0007";
const rania: Actor = { kind: "human", personId: "ps-rania" };

async function submitAndFund(svc: DemoServices): Promise<void> {
  const lines = await svc.promotions.lines(RH);
  const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
  await svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true, agreedAt: "2026-09-24T00:00:00+04:00" }, rania);
  await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
  await svc.tradeActivities.approve(RH, { byPersonId: "ps-arjun", note: "Approved with the AED 40,000 reallocation from PRM-2026-0158-L12." });
}

describe("decisionQueue on the seed (the presenter jumps straight to Act 7)", () => {
  const w = buildSeedWorld();
  it("has nothing awaiting the General Manager yet; three Ramadan plans are coming; two sit with the Head of Sales", () => {
    const q = decisionQueue(w, 2);
    expect(q.mine).toEqual([]);
    expect(q.coming.map((i) => [i.id, i.where, i.why])).toEqual([
      [RH, "Being drafted", "Above AED 500K"],
      // At ACT.PRINCIPAL_RET (the principal returned it): back with the initiator, read from the stage code (D62).
      ["PRM-2026-0172", "Sent back, being reworked", "AED 150K–500K at a strategic account"],
      ["PRM-2026-0174", "Being drafted", "AED 150K–500K at a strategic account"]
    ]);
    expect(q.other.map((i) => [i.id, i.where])).toEqual([["PRM-2026-0166", "With Nadia Khoury"], ["PRM-2026-0157", "With Nadia Khoury"]]);
    expect(decisionQueue(w, 1).mine.map((i) => i.id)).toEqual(["PRM-2026-0166", "PRM-2026-0157"]);
  });
  it("opens the first plan coming, read-only, and averages Tariq's seven level decisions of record at 1.2 days (D113)", () => {
    const v = decisionsView(w, undefined, "ps-tariq", NOW);
    expect([v.me.name, v.me.level, v.selectedId, v.selected?.group]).toEqual(["Tariq Al Mansoori", 2, RH, "coming"]);
    expect(v.selected?.notYours).toBe("Rania Aziz is still building this plan (draft); it reaches you after submission and the funds step.");
    // D113: the levels of record, not the legacy authority entries. Tariq approved level 4 of 0133, 0142, 0149, 0152, 0153
    // and 0161 (the six legacy decisions) and of 0172 (returned by the principal since, so it has no legacy entry): 7.
    // Each is timed from the step reaching him: Khalid's level 2 the day before at 14:00 (1.08 days, six of them), and on
    // 0161, where level 4 runs alone, Arjun's funds review (2.23 days): (6 × 1.083 + 2.229) / 7 = 1.25 → 1.2. The legacy
    // reading timed every decision from funds review (2.2 over six), counting Khalid's level-2 time as Tariq's.
    expect(averageAuthorityDecisionDays(w, "ps-tariq")).toEqual({ days: 1.2, count: 7 });
    const p133 = w.promotions.find((p) => p.id === "PRM-2026-0133");
    if (p133 === undefined) throw new Error("PRM-2026-0133");
    expect(authorityDecisionsBy(p133, "ps-tariq", w).map((x) => [x.decision.level, x.since, x.decision.at])).toEqual([[4, "2026-05-10T14:00:00+04:00", "2026-05-11T16:00:00+04:00"]]);
    expect(v.stats).toMatchObject({ awaiting: 0, value: 0, avgDays: 1.2, decided: 7, coming: 3, comingValue: 1_040_000, other: 2, otherWith: "Nadia Khoury" });
    expect(decisionsView(w, "PRM-2026-0166", "ps-tariq", NOW).selected?.notYours).toBe("The authority matrix routes this to Nadia Khoury (Head of Sales): AED 150K–500K.");
  });
});

describe("Act 7 at Decisions: Ramadan after the funds step", () => {
  const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  let w: World;
  beforeAll(async () => {
    await submitAndFund(svc);
    w = svc.debugWorld();
  });
  it("puts Ramadan in the General Manager's queue: above AED 500K, AED 610,000", () => {
    const v = decisionsView(w, undefined, "ps-tariq", NOW);
    expect(v.queue.mine.map((i) => [i.id, i.why, i.where, i.amount, i.partnerName])).toEqual([[RH, "Above AED 500K", "Awaiting you", 610_000, "Palmgate Hypermarkets"]]);
    expect(v.queue.mine[0].waitingSince).toBe(NOW);
    expect(v.stats).toMatchObject({ awaiting: 1, value: 610_000, coming: 2 });
    expect([v.selectedId, v.selected?.group, v.selected?.notYours]).toEqual([RH, "mine", null]);
    expect(v.selected?.fundsNote).toMatchObject({ byName: "Arjun Menon", decision: "approved_with_note", note: "Approved with the AED 40,000 reallocation from PRM-2026-0158-L12." });
  });
  it("shows the rules verdict Approve with note and a brief whose recommendation is that verdict, every number from the engines", () => {
    const s = decisionsView(w, RH, "ps-tariq", NOW).selected;
    if (s === null) throw new Error("selected");
    expect(s.facts.verdict.label).toBe("Approve with note");
    const text = Object.fromEntries(s.brief.map((b) => [b.key, b.text]));
    expect(s.brief.map((b) => b.label)).toEqual(["What", "Why", "Cost", "Forecast", "Risks", "Recommendation"]);
    expect(text.what).toBe("Ramadan Hydration 2027: AED 610,000 of Halden Chill support at Palmgate Hypermarkets, 14 stores, with display, price-off and free goods.");
    expect(text.cost).toBe("It takes Halden FY27 H1 to 97% of its AED 2,400,000 cap, leaving AED 70,000. The Budget Guardian proposes moving AED 40,000 from PRM-2026-0158-L12, which would bring it to 95.4%.");
    expect(text.forecast).toBe("8,059 to 12,526 incremental cases over a 22,191-case baseline. The margin return is −72.41%, so the case rests on volume and share, not on margin.");
    expect(text.risks).toBe("Funds risk is medium (51/100): Palmgate requests have historically run 18% above what was approved. Advisory: Palmgate's slots not committed.");
    expect(text.recommendation).toBe("Approve with note: record the AED 40,000 reallocation, ask for Palmgate's slot commitment before terms go out and hold claims to the approved amount.");
  });
  it("a hold verdict recommends holding, with the rules' reasons", () => {
    const d = decisionsView(buildSeedWorld(), RH, "ps-tariq", NOW).selected;
    if (d === null) throw new Error("selected");
    expect(illustrativeBrief(d.facts, d.forecast).at(-1)?.text).toBe("Hold: 3 issues would get it sent back.");
  });
  it("approving through the levels and the principal (the activity's own steps, D62) locks the plan at Approved; the queue empties", async () => {
    await approveThrough(svc, RH);
    const after = svc.debugWorld();
    const p = after.promotions.find((x) => x.id === RH);
    expect([p?.status, p?.stage]).toEqual(["approved", "publish"]);
    const v = decisionsView(after, RH, "ps-tariq", NOW);
    expect(v.queue.mine).toEqual([]);
    expect([v.selected?.group, v.selected?.notYours, v.selected?.facts.trail.map((t) => [t.step, t.decision, t.byName])]).toEqual([
      null,
      "Approved: there is no decision to make here.",
      // D113: the trail reads the decisions of record: funds review (the legacy funds entry stays its record), each level's
      // approver of record and the principal's approval (until fix-B it showed the funds decision only).
      [
        ["Funds step", "Approved with note", "Arjun Menon"],
        ["Level 1 · Key Account Lead", "Approved", "Farah Mansour"],
        ["Level 2 · Sales Manager", "Approved", "Khalid Nasser"],
        ["Level 3 · Sales Unit Head", "Approved", "Nadia Khoury"],
        ["Level 4 · Commercial Director", "Approved", "Tariq Al Mansoori"],
        ["Principal approval", "Approved", "Daniel Brooks"]
      ]
    ]);
    expect(p?.tradeActivity?.stageCode).toBe("ACT.APPROVED");
    // D113: Tariq's level-4 approval of Ramadan counts: seven on the seed, eight now (until fix-B it stayed 6). The demo
    // clock does not move here, so Ramadan's decision took 0 days: (8.729 + 0) / 8 = 1.09 → 1.1.
    expect(averageAuthorityDecisionDays(after, "ps-tariq")).toEqual({ days: 1.1, count: 8 });
  });
});
