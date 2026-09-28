import { describe, expect, it } from "vitest";
import { createDemoClock } from "@/demo/clock";
import { toDubaiIso } from "@/lib/time";
import { createDemoServices } from "@/services/demo";
import { CATCH_UP_EVENT, catchUpAgents, catchUpRanToday, runCatchUp } from "./runtime";

const ADMIN = "ps-leena";

async function setup() {
  const clock = createDemoClock();
  const s = createDemoServices({ clock });
  const policies = await s.agents.policies();
  const idOf = (agent: string) => policies.find((p) => p.agent === agent)?.id ?? "";
  return { clock, s, idOf };
}

describe("the morning catch-up", () => {
  it("is off by default: the seed marks no agent, so opening the app changes nothing", async () => {
    const { clock, s } = await setup();
    expect(catchUpAgents({ agentPolicies: await s.agents.policies() })).toEqual([]);
    expect(await runCatchUp(s, clock)).toEqual([]);
  });

  it("runs the marked agents once a day with the catch-up trigger, and a second open does nothing", async () => {
    const { clock, s, idOf } = await setup();
    await s.agents.updatePolicy(idOf("principal_reporter"), { byPersonId: ADMIN, catchUp: true });
    await s.agents.updatePolicy(idOf("evidence_chaser"), { byPersonId: ADMIN, catchUp: true });
    expect(catchUpAgents({ agentPolicies: await s.agents.policies() })).toEqual(["principal_reporter", "evidence_chaser"]);
    const first = await runCatchUp(s, clock);
    expect(first.map((r) => r.agent)).toEqual(["principal_reporter", "evidence_chaser"]);
    const runs = await s.agents.runs({});
    const today = runs.filter((r) => r.trigger.event === CATCH_UP_EVENT);
    expect(today.length).toBe(first.reduce((a, r) => a + r.logged.length, 0));
    expect(today.length).toBeGreaterThan(0);
    expect(catchUpRanToday({ agentRuns: runs }, toDubaiIso(clock.now()))).not.toBeNull();
    expect(await runCatchUp(s, clock)).toEqual([]);
  });

  it("skips a marked agent that is switched off, and taking it out stores catchUp 0", async () => {
    const { clock, s, idOf } = await setup();
    await s.agents.updatePolicy(idOf("evidence_chaser"), { byPersonId: ADMIN, catchUp: true });
    await s.agents.updatePolicy(idOf("evidence_chaser"), { byPersonId: ADMIN, enabled: false });
    expect(await runCatchUp(s, clock)).toEqual([]);
    const p = await s.agents.updatePolicy(idOf("evidence_chaser"), { byPersonId: ADMIN, catchUp: false });
    expect(p.values.catchUp).toBe(0);
  });
});
