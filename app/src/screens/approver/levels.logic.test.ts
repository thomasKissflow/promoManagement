import { beforeAll, describe, expect, it } from "vitest";
import type { World } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices, type DemoServices } from "@/services/demo";
import { coauthorPatch, coauthorSummary, levelDecisionsView } from "./levels.logic";

const NOW = DEMO_DESIGN_NOW;
const RH = "PRM-2027-0007";

async function toLevel1(svc: DemoServices): Promise<void> {
  const lines = (await svc.promotions.lines(RH)).map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
  await svc.promotions.updateDraft(RH, { lines }, { kind: "human", personId: "ps-rania" });
  await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
  await svc.tradeActivities.approve(RH, { byPersonId: "ps-arjun", note: "Within the envelope after the reallocation" });
}

describe("Decisions by level on the seed (jumping straight to Act 7)", () => {
  const w = buildSeedWorld();
  it("queues level 2's two activities, the escalated one first, and opens it with its deciders and the services' check", () => {
    const v = levelDecisionsView(w, undefined, "ps-tariq", NOW);
    expect(v.groups.map((g) => [g.level, g.items.map((i) => i.id)])).toEqual([[1, []], [2, ["PRM-2026-0166", "PRM-2026-0157"]], [3, []], [4, []]]);
    expect(v.stats).toEqual({ waiting: 2, value: 700_000, overdue: 1, escalated: 1, reapprovals: 0 });
    const s = v.selected;
    expect(s?.activity.id).toBe("PRM-2026-0166");
    expect(s?.level).toMatchObject({ level: 2, overdue: true, title: "Sales Manager", stageLabel: "Sales Manager approval overdue", approverNames: ["Khalid Nasser"], escalationNames: ["Nadia Khoury"] });
    expect(s?.deciders).toEqual([{ id: "ps-khalid", name: "Khalid Nasser", escalation: false }, { id: "ps-nadia", name: "Nadia Khoury", escalation: true }]);
    expect(s?.acting).toMatchObject({ personId: "ps-khalid", self: false });
    expect(s?.check?.allowed).toBe(true);
    expect(s?.check?.verification.verdict).toBe("ok");
    expect(s?.sendBack.map((t) => t.code)).toEqual(["ACT.REQ"]);
    expect([s?.coauthor, s?.fastForward, s?.tamperNotices]).toEqual([false, [], []]);
  });
  it("lets the presenter decide as the escalation on the overdue step", () => {
    const s = levelDecisionsView(w, "PRM-2026-0166", "ps-tariq", NOW, "ps-nadia").selected;
    expect(s?.acting).toMatchObject({ personId: "ps-nadia", name: "Nadia Khoury" });
    expect(s?.check?.allowed).toBe(true);
  });
  it("opens an activity outside a level read-only, saying where it is", () => {
    const s = levelDecisionsView(w, RH, "ps-tariq", NOW).selected;
    expect([s?.level, s?.acting, s?.notAtLevel]).toEqual([null, null, "Ramadan Hydration 2027 is at Request: there is no level decision to make here."]);
  });
  it("flags a tampered routing record: the approval is refused and Admin's notice is ready", () => {
    const t = buildSeedWorld();
    const p = t.promotions.find((x) => x.id === "PRM-2026-0157");
    if (p?.tradeActivity === undefined) throw new Error("seed");
    p.tradeActivity.levels[1].approverIds = ["ps-tariq"];
    const s = levelDecisionsView(t, "PRM-2026-0157", "ps-tariq", NOW).selected;
    expect(s?.check?.verification.verdict).toBe("tampered");
    expect(s?.check?.allowed).toBe(false);
    expect(s?.tamperNotices.map((n) => [n.event, n.recipientLabel])).toEqual([["routing_tampered", "Leena Varghese"]]);
  });
});

describe("Act 7 at level 1: Farah as co-author", () => {
  const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
  let w: World;
  beforeAll(async () => {
    await toLevel1(svc);
    w = svc.debugWorld();
  });
  it("opens Ramadan at level 1 for Farah, co-author, with the fast-forward only from level 2", () => {
    const s = levelDecisionsView(w, RH, "ps-tariq", NOW).selected;
    expect(s?.level).toMatchObject({ level: 1, title: "Key Account Lead", approverNames: ["Farah Mansour"] });
    expect(s?.acting).toMatchObject({ personId: "ps-farah", holds: "Level 1 approvers" });
    expect([s?.coauthor, s?.lines.length, s?.fastForward]).toEqual([true, 18, []]);
    expect(s?.sla).toMatchObject({ overdue: false, text: "Due in 3 days" });
    expect(s?.facts.verdict.verdict).toBe("approve_with_note");
  });
  it("builds the co-author's edit as one patch: a target changes, the spend does not", () => {
    const s = levelDecisionsView(w, RH, "ps-tariq", NOW).selected;
    if (s === null) throw new Error("no selection");
    const alAin = s.lines.find((l) => l.item === "Palmgate Al Ain");
    if (alAin === undefined) throw new Error("no Al Ain line");
    const r = coauthorPatch(s.lines, { [alAin.id]: { target: "700" } }, { now: 60, typed: "60" });
    expect([r.errors, r.changed, r.delta]).toEqual([[], [alAin.id], 0]);
    expect(r.patch?.lines?.find((l) => l.storeId === "st-pg-al-ain")?.targetQty).toBe(700);
    expect(r.patch?.activity).toBeUndefined();
    expect(coauthorSummary(610_000, r)).toBe("1 line changed · AED 610,000 (no change in spend)");
    expect(coauthorPatch(s.lines, {}, { now: 60, typed: "140" }).errors).toEqual(["Co-funding is a share from 0 to 100%."]);
    expect(coauthorPatch(s.lines, {}, { now: 60, typed: "50" }).patch).toEqual({ activity: { cofundingPct: 50 } });
  });
  it("after level 1, offers the presenter's fast-forward of levels 2 and 3 and lists what level 1 changed", async () => {
    const s0 = levelDecisionsView(svc.debugWorld(), RH, "ps-tariq", NOW).selected;
    const alAin = s0?.lines.find((l) => l.item === "Palmgate Al Ain");
    const r = coauthorPatch(s0?.lines ?? [], { [alAin?.id ?? ""]: { target: "700" } }, { now: 60, typed: "60" });
    await svc.tradeActivities.update(RH, r.patch ?? {}, { byPersonId: "ps-farah" });
    await svc.tradeActivities.approve(RH, { byPersonId: "ps-farah" });
    const s = levelDecisionsView(svc.debugWorld(), RH, "ps-tariq", NOW).selected;
    expect(s?.level?.level).toBe(2);
    expect(s?.fastForward).toEqual([2, 3]);
    expect(s?.changes.map((c) => c.by)).toEqual(["Farah Mansour"]);
    expect(s?.route.steps.find((x) => x.key === "l1")?.decided).toBe("Approved by Farah Mansour on 24 Sep 2026");
  });
});
