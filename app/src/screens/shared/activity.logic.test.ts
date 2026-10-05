import { describe, expect, it } from "vitest";
import type { TradeActivity } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { actingAs, activityRoute, DEMO_COLLAPSE_NOTE, levelQueue, noticesFor, reapprovalOf, slaView, spineOf, stageLabel } from "./activity.logic";

const NOW = DEMO_DESIGN_NOW;
const act = (w: ReturnType<typeof buildSeedWorld>, id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;

describe("the approval route (Act 6: who will approve, with names and why)", () => {
  it("previews Ramadan Hydration's route live under Governed: funds review at 97%, four named levels, then the principal", () => {
    const w = buildSeedWorld();
    const r = activityRoute(act(w, "PRM-2027-0007"), w, NOW);
    expect(r.source).toBe("preview");
    expect(r.blocked).toBe(false);
    expect(r.lands).toBe("ACT.FUNDS");
    expect(r.steps.map((s) => [s.key, s.who, s.role, s.state])).toEqual([
      ["submit", "Rania Aziz", "Initiator", "current"],
      ["funds", "Arjun Menon", "Commercial Finance", "next"],
      ["l1", "Farah Mansour", "Key Account Lead", "next"],
      ["l2", "Khalid Nasser", "Sales Manager", "next"],
      ["l3", "Nadia Khoury", "Sales Unit Head", "next"],
      ["l4", "Tariq Al Mansoori", "Commercial Director", "next"],
      ["principal", "Daniel Brooks", "Halden Beverages", "next"],
      ["approved", "Agreement issued", "Customer accepts on the portal", "next"]
    ]);
    expect(r.steps[1].why).toBe("The approval rules ask for funds review; the envelope is at 97.1% with this plan");
    expect(r.steps[2].why).toBe("Runs by the rule: Levels 1–3 required. Level 1 · Key Account Lead: Farah Mansour (DIR-01, 2 scope matches, priority 100). Escalation: Khalid Nasser.");
    expect(r.steps[5].why).toMatch(/^Runs by the rules: Level 4 required below full principal funding; Level 4 required above 500,000\. Level 4 · Commercial Director: Tariq Al Mansoori/);
    expect(r.preset).toBe("Governed");
    expect(r.steps[6].why).toBe("Co-funded at 60% and Halden Beverages has workspace access, so it approves after the internal levels");
  });

  it("shows a blocked level with the gap when the directory has no row for it (the no-match side trip)", () => {
    const w = buildSeedWorld();
    const row = w.approverDirectory.find((d) => d.id === "dir-01");
    if (row !== undefined) row.status = "retired";
    const r = activityRoute(act(w, "PRM-2027-0007"), w, NOW);
    expect(r.blocked).toBe(true);
    expect(r.blockReasons).toEqual(["Key Account Lead for Central: no directory row matches. Submit is blocked."]);
    expect(r.steps.find((s) => s.key === "l1")).toMatchObject({ who: "No approver found", state: "blocked" });
  });

  it("reads the routing of record once submitted: Cash & Carry Ramadan Bulk is in level 2's overdue step", () => {
    const w = buildSeedWorld();
    const p = act(w, "PRM-2026-0166");
    const r = activityRoute(p, w, NOW);
    expect(r.source).toBe("record");
    expect(r.steps.find((s) => s.state === "current")?.key).toBe("l2");
    expect(r.steps.map((s) => [s.key, s.who, s.state])).toEqual([
      ["submit", "Omar Haddad", "done"], ["funds", "Arjun Menon", "done"], ["l2", "Khalid Nasser", "current"], ["principal", "Daniel Brooks", "next"], ["approved", "Agreement issued", "next"]
    ]);
    expect(r.steps[1].decided).toBe("Approved by Arjun Menon on 18 Sep 2026");
  });
});

describe("who acts in this session", () => {
  it("acts as the session's own person when it holds the step, and as the assignee with the demo note otherwise", () => {
    const w = buildSeedWorld();
    expect(actingAs(act(w, "PRM-2027-0007"), w, "ps-rania")).toMatchObject({ personId: "ps-rania", self: true, note: null });
    const l2 = actingAs(act(w, "PRM-2026-0157"), w, "ps-tariq");
    expect(l2?.self).toBe(false);
    expect(l2?.note).toBe(DEMO_COLLAPSE_NOTE);
    expect(l2?.personId).toBe(act(w, "PRM-2026-0157").tradeActivity.levels[1].approverIds[0]);
  });
});

describe("the level queue, the SLA and the markers", () => {
  it("groups the activities at a level, the overdue first, with the SLA in words", () => {
    const w = buildSeedWorld();
    const q = levelQueue(w, NOW);
    expect(q.map((g) => [g.level, g.title])).toEqual([[1, "Key Account Lead"], [2, "Sales Manager"], [3, "Sales Unit Head"], [4, "Commercial Director"]]);
    const l2 = q[1].items.map((i) => [i.id, i.overdue, i.sla?.overdue]);
    expect(l2).toEqual([["PRM-2026-0166", true, true], ["PRM-2026-0157", false, true]]);
    expect(q[1].items[0].sla?.text).toMatch(/^\d+ days? in the overdue step$/);
    expect(q[1].items[1].sla?.text).toMatch(/^Overdue by \d+ days?$/);
  });
  it("marks a re-approval after the principal's return, and says nothing outside a level", () => {
    const w = buildSeedWorld();
    expect(reapprovalOf(act(w, "PRM-2026-0172"))).toBeNull();
    expect(slaView(act(w, "PRM-2027-0007"), w, NOW)).toBeNull();
  });
  it("labels stages from the stage map and walks the spine", () => {
    const w = buildSeedWorld();
    expect(stageLabel(w, "ACT.L2_OD")).toBe("Sales Manager approval overdue");
    expect(spineOf(act(w, "PRM-2026-0166"), w).filter((s) => s.state === "current").map((s) => s.key)).toEqual(["approval"]);
    expect(spineOf(act(w, "PRM-2026-0168"), w).find((s) => s.state === "current")?.key).toBe("cancelled");
  });
  it("lists a role's notices from the log, newest first", () => {
    const w = buildSeedWorld();
    w.notificationLog = [
      { id: "NL-0001", ruleId: "ntf-01", event: "submitted", recipientPersonId: "ps-farah", recipientLabel: "Farah Mansour", channel: "in_app", subject: "a", body: "b", record: { flow: "promotions", id: "PRM-2027-0007" }, at: "2026-09-24T09:00:00+04:00", status: "sent" },
      { id: "NL-0002", ruleId: "ntf-05", event: "principal_approval_needed", recipientPersonId: "ps-daniel", recipientLabel: "Daniel Brooks", channel: "email", subject: "c", body: "d", record: { flow: "promotions", id: "PRM-2027-0007" }, at: "2026-09-24T10:00:00+04:00", status: "sent" }
    ];
    expect(noticesFor(w, "approver", null).map((n) => n.entry.id)).toEqual(["NL-0001"]);
    expect(noticesFor(w, "principal", "pr-halden").map((n) => n.entry.id)).toEqual(["NL-0002"]);
    expect(noticesFor(w, "principal", "pr-orchardline")).toEqual([]);
  });
});
