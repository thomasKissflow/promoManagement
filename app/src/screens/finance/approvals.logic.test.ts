import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { approvalsView, fundsActivity } from "./approvals.logic";

describe("funds review on the new spine", () => {
  const w = buildSeedWorld();
  it("says who decides after funds review from the routing of record, and acts as Arjun", () => {
    const a = fundsActivity(w, "PRM-2026-0170", "ps-arjun", DEMO_DESIGN_NOW);
    expect(a).toMatchObject({ next: "Goes to Grace Mathew, Sales Manager (level 2) next", nextWho: "Grace Mathew, Sales Manager", nextShort: "Sales Manager · level 2" });
    expect(a?.acting).toMatchObject({ personId: "ps-arjun", self: true });
    expect(a?.route.steps.find((x) => x.state === "current")?.key).toBe("funds");
  });
  it("opens the largest at funds review with its activity view", () => {
    const v = approvalsView(w, undefined, "ps-arjun", DEMO_DESIGN_NOW);
    expect(v.queue.map((q) => q.id)).toEqual(["PRM-2026-0170", "PRM-2026-0163"]);
    expect(v.activity?.nextShort).toBe("Sales Manager · level 2");
  });
});
