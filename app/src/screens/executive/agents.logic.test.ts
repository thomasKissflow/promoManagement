import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { agentActivityView, runValue } from "./agents.logic";

describe("agentActivityView · Executive's Agents on the seed", () => {
  const w = buildSeedWorld();
  const v = agentActivityView(w);

  it("carries one card per agent, ranked by runs, summing to the world's agent runs", () => {
    expect(v.cards.length).toBe(8);
    expect(v.cards.reduce((a, c) => a + c.runs, 0)).toBe(w.agentRuns.length);
    expect([...v.cards].sort((a, b) => b.runs - a.runs)).toEqual(v.cards);
  });

  it("computes the totals from every stored run", () => {
    expect(v.totals).toEqual({ runs: 37, escalated: 7, undone: 0, valueInvolved: 5_190_400 });
  });

  it("lists recent runs newest first, matching the world's run count", () => {
    expect(v.recent.length).toBe(w.agentRuns.length);
    expect(v.recent.map((x) => x.run.at)).toEqual([...v.recent.map((x) => x.run.at)].sort().reverse());
  });

  it("gives the Straight-Through Settler's runs the settlement amount as their value, never double-counted with the claim", () => {
    const settler = v.recent.find((x) => x.run.agent === "straight_through_settler" && x.value > 0);
    expect(settler).toBeDefined();
    expect(runValue(settler!.run, w)).toBe(settler!.value);
  });
});
