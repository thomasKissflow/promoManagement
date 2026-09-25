import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { defaultAgentPolicy, POLICY_DEFAULTS, policyValue, type DefaultedAgent } from "./policy";

describe("POLICY_DEFAULTS", () => {
  it("holds the same values the seed stores for each agent, so a missing console value changes nothing", () => {
    const w = buildSeedWorld();
    for (const agent of Object.keys(POLICY_DEFAULTS) as DefaultedAgent[]) {
      expect(w.agentPolicies.find((p) => p.agent === agent)?.values, agent).toEqual(POLICY_DEFAULTS[agent]);
    }
  });
  it("builds an enabled default policy and falls back per key", () => {
    const p = defaultAgentPolicy("straight_through_settler");
    expect(p).toMatchObject({ agent: "straight_through_settler", enabled: true, values: { minConfidence: 0.9, valueLimit: 150_000 } });
    expect(policyValue({ ...p, values: {} }, "valueLimit", POLICY_DEFAULTS.straight_through_settler.valueLimit)).toBe(150_000);
  });
});
