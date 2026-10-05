// How screens reach the agent runtime: bound to the services and the demo clock from the provider, so a screen never
// imports the demo implementation. Writes land through the services, which invalidate the affected queries.
import { useMemo } from "react";
import type { AgentKey, Id } from "@/domain/types";
import type { LineClaimEdit, ReworkRecheckDecision } from "@/domain/engines";
import { useClock } from "@/services/clock-context";
import { useServices } from "@/services/provider";
import type { DeductionIntakeInput } from "@/services/contracts";
import { readDeduction, recheckRework, runAgent, runCatchUp, runDueAgents, runSettlerOn, type AgentRunReport } from "./runtime";

export interface AgentRuntime {
  /** "Run now" for one agent. */
  run(agent: AgentKey): Promise<AgentRunReport>;
  /** The presenter's "run all due agents". */
  runAll(): Promise<AgentRunReport[]>;
  /** Today's morning catch-up (the agents marked for it); force runs it again even if today's is on record. */
  catchUp(opts?: { force?: boolean }): Promise<AgentRunReport[]>;
  /** The Settler on one activity: finance review within its limits and the ERP watch (never posting approval, D29). */
  settlerOn(activityId: Id): Promise<AgentRunReport>;
  /** The Exception Queue Worker's re-check of an activity's open proof or master data arm, logged as its run. */
  recheck(activityId: Id, edits?: readonly LineClaimEdit[]): Promise<{ report: AgentRunReport; decisions: ReworkRecheckDecision[] }>;
  /** Claim Intake reads a deduction from its channel (the portal claim in the analyst's session, D36). */
  readDeduction(input: DeductionIntakeInput): Promise<{ report: AgentRunReport; claimId: Id | null }>;
}

export function useAgentRuntime(): AgentRuntime {
  const services = useServices();
  const clock = useClock();
  return useMemo(() => {
    const c = clock ?? { now: () => Date.now() };
    return {
      run: (agent) => runAgent(agent, services, c),
      runAll: () => runDueAgents(services, c),
      catchUp: (opts) => runCatchUp(services, c, opts),
      settlerOn: (id) => runSettlerOn(id, services, c),
      recheck: (id, edits) => recheckRework(id, services, c, edits),
      readDeduction: (input) => readDeduction(input, services, c)
    };
  }, [services, clock]);
}
