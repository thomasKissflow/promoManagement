import { describe, expect, it } from "vitest";
import type { AgentRun } from "@/domain/types";
import { agentFailure, agentOutcome } from "./agentOutcome.logic";

const run = { id: "AR-1" } as AgentRun;

describe("agentOutcome (ui-5, ui-6)", () => {
  it("is success only when the agent ran and logged a move", () => {
    expect(agentOutcome({ status: "ran", logged: [run], summary: "completed ERP posting on 1 activity (Simulated ERP)", error: null })).toEqual({ done: true, tone: "proof", text: "completed ERP posting on 1 activity (Simulated ERP)" });
    expect(agentOutcome({ status: "ran", logged: [], summary: "Checked 0 lines. Nothing new to log.", error: null })).toMatchObject({ done: false, tone: "muted" });
  });
  it("mutes a switched-off agent and marks a stopped run critical", () => {
    expect(agentOutcome({ status: "off", logged: [], summary: "Straight-Through Settler is switched off in the Agent console, so nothing ran.", error: null })).toMatchObject({ done: false, tone: "muted" });
    expect(agentOutcome({ status: "failed", logged: [], summary: "Stopped: Kissflow did not answer", error: "Kissflow did not answer" })).toMatchObject({ done: false, tone: "critical" });
    expect(agentFailure(new Error("network"))).toEqual({ done: false, tone: "critical", text: "Stopped: network" });
  });
});
