import { describe, expect, it } from "vitest";
import { POLICY_DEFAULTS } from "@/domain/engines";
import { buildSeedWorld } from "@/seed/world";
import { policiesView } from "./policies.logic";

describe("policiesView", () => {
  const w = buildSeedWorld();
  const v = policiesView(w, "/admin/agents");

  it("reads the live Policy record's values, not retyped numbers", () => {
    expect(v.policy).toEqual(w.policies[0]);
    expect(v.readinessWindowDays).toBe(3);
    expect(v.erpWarnShare).toBe(0.9);
    expect(v.confidenceWeights).toEqual({ plan: 0.3, evidence: 0.3, erp: 0.2, amount: 0.2 });
  });

  it("lists every mechanic's own claim tolerance, price-off included at 2%", () => {
    expect(v.mechanicTolerances).toHaveLength(w.mechanics.length);
    const priceOff = v.mechanicTolerances.find((m) => m.mechanicId === "mech-price-off");
    expect(priceOff).toMatchObject({ name: "Price-off", tolerancePct: 0.02, evidence: "sell_out" });
  });

  it("carries the seven agents with a POLICY_DEFAULTS entry, each field's default value straight from the code", () => {
    expect(v.agentDefaults.map((r) => r.agent).sort()).toEqual(Object.keys(POLICY_DEFAULTS).sort());
    const settler = v.agentDefaults.find((r) => r.agent === "straight_through_settler");
    expect(settler?.fields.map((f) => [f.field.key, f.value])).toEqual([
      ["minConfidence", 0.9],
      ["valueLimit", 150_000]
    ]);
    expect(v.agentDefaults.every((r) => r.editHref === "/admin/agents")).toBe(true);
  });
});
