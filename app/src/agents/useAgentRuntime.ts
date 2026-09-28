// How screens reach the agent runtime: bound to the services and the demo clock from the provider, so a screen never
// imports the demo implementation. Writes land through the services, which invalidate the affected queries.
import { useMemo } from "react";
import type { AgentKey } from "@/domain/types";
import { useClock } from "@/services/clock-context";
import { useServices } from "@/services/provider";
import { runAgent, runCatchUp, runDueAgents, type AgentRunReport } from "./runtime";

export interface AgentRuntime {
  /** "Run now" for one agent. */
  run(agent: AgentKey): Promise<AgentRunReport>;
  /** The presenter's "run all due agents". */
  runAll(): Promise<AgentRunReport[]>;
  /** Today's morning catch-up (the agents marked for it); force runs it again even if today's is on record. */
  catchUp(opts?: { force?: boolean }): Promise<AgentRunReport[]>;
}

export function useAgentRuntime(): AgentRuntime {
  const services = useServices();
  const clock = useClock();
  return useMemo(() => {
    const c = clock ?? { now: () => Date.now() };
    return { run: (agent) => runAgent(agent, services, c), runAll: () => runDueAgents(services, c), catchUp: (opts) => runCatchUp(services, c, opts) };
  }, [services, clock]);
}
