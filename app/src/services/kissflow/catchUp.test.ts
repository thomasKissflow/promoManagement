// The morning catch-up switch is a PG Policy key/value row (agent.<agent>.catchUp): saved to Kissflow and read back.
import { expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { kissflowFactory } from "../factories";

it("saves an agent's catch-up switch to Kissflow and reads it back after a reopen", async () => {
  const f = kissflowFactory();
  const svc = f.make();
  const chaser = (await svc.agents.policies()).find((p) => p.agent === "evidence_chaser");
  await svc.agents.updatePolicy(chaser?.id ?? "", { byPersonId: "ps-leena", catchUp: true });
  const again = await f.reopen(svc, DEMO_DESIGN_NOW);
  expect((await again.agents.policies()).find((p) => p.agent === "evidence_chaser")?.values.catchUp).toBe(1);
});
