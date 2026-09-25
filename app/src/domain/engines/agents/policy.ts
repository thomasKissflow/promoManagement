// Shared shape of an agent decision. Decisions only: the 2F agent runtime acts on them and writes the Agent Run.
import type { AgentPolicy, RoleKey } from "@/domain/types";

export type AgentOutcome = "done" | "escalated" | "skipped";

/** A policy value with its default (AgentPolicy.values is editable in the Agent console). */
export function policyValue(p: AgentPolicy, key: string, fallback: number): number {
  const v = p.values[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

export const SWITCHED_OFF = "Switched off in the Agent console.";

export interface DecisionBase {
  outcome: AgentOutcome;
  reasons: string[];
  policyApplied: Record<string, number | boolean>;
  escalatedTo: RoleKey | null;
}
