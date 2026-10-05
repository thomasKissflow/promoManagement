// What a person-triggered agent run did, in the tone the screen shows it (fix-1, ui-5 / ui-6): success green only when the
// agent ran and logged a move; a switched-off agent is muted; a stopped run is critical. A run that changed nothing keeps
// the person's own controls in place. Pure.
import type { AgentRunReport } from "@/agents/runtime";

export interface AgentOutcome {
  /** The agent ran and did something (a run was logged). */
  done: boolean;
  tone: "proof" | "muted" | "critical";
  text: string;
}

export function agentOutcome(r: Pick<AgentRunReport, "status" | "logged" | "summary" | "error">): AgentOutcome {
  if (r.status === "failed") return { done: false, tone: "critical", text: r.summary };
  if (r.status === "off") return { done: false, tone: "muted", text: r.summary };
  return r.logged.length > 0 ? { done: true, tone: "proof", text: r.summary } : { done: false, tone: "muted", text: r.summary };
}

/** A run that could not even start (the promise rejected): said plainly, in the critical tone. */
export const agentFailure = (e: unknown): AgentOutcome => ({ done: false, tone: "critical", text: `Stopped: ${e instanceof Error ? e.message : String(e)}` });

export const OUTCOME_CLASS: Record<AgentOutcome["tone"], string> = { proof: "text-proof", muted: "text-muted", critical: "text-critical-ink" };
