import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { principalApprovalsView } from "./approvals.logic";

const NOW = DEMO_DESIGN_NOW;

describe("the principal's Approvals", () => {
  it("has nothing waiting on Halden on the seed, and shows Orchardline its return of Ramadan Suhoor Bars", () => {
    const w = buildSeedWorld();
    const halden = principalApprovalsView(w, "pr-halden", undefined, "ps-daniel", NOW);
    expect([halden.principalName, halden.queue, halden.selected, halden.stats.awaiting]).toEqual(["Halden Beverages", [], null, 0]);
    const orchard = principalApprovalsView(w, "pr-orchardline", undefined, "ps-claire", NOW);
    expect(orchard.returned.map((r) => [r.id, r.step])).toEqual([["PRM-2026-0172", "Returned to the distributor"]]);
    const s = principalApprovalsView(w, "pr-orchardline", "PRM-2026-0172", "ps-claire", NOW).selected;
    expect([s?.atPrincipal, s?.acting, s?.dispute?.byName]).toEqual([false, null, "Claire Whitfield"]);
  });
  it("queues an activity after its internal levels with Halden's share, Daniel acting on it, and never another principal's", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    await svc.tradeActivities.approve("PRM-2026-0166", { byPersonId: "ps-khalid" });
    const v = principalApprovalsView(svc.debugWorld(), "pr-halden", undefined, "ps-daniel", NOW);
    expect(v.queue.map((q) => [q.id, q.step, q.cofundingPct, q.share])).toEqual([["PRM-2026-0166", "Approval after the internal levels", 60, 276_000]]);
    expect(v.stats).toMatchObject({ awaiting: 1, share: 276_000 });
    expect(v.selected).toMatchObject({ atPrincipal: true, prePlan: false, share: 276_000, stepLabel: "Pending principal approval" });
    expect(v.selected?.acting).toMatchObject({ personId: "ps-daniel", self: true });
    expect(v.selected?.route.steps.find((x) => x.key === "l2")?.decided).toBe("Approved by Khalid Nasser on 24 Sep 2026");
    expect(principalApprovalsView(svc.debugWorld(), "pr-verdalia", undefined, "ps-lina", NOW).queue).toEqual([]);
  });
});
