// Shared shape of an agent decision. Decisions only: the 2F agent runtime acts on them and writes the Agent Run.
import type { AgentKey, AgentPolicy, RoleKey } from "@/domain/types";

export type AgentOutcome = "done" | "escalated" | "skipped";

/**
 * Every agent-policy fallback, by agent: what a decision uses when the Agent console holds no value for a key.
 * The seed stores the same values; the console edits AgentPolicy.values, never these.
 */
export const POLICY_DEFAULTS = {
  claim_intake: { minExtractionConfidence: 0.85 },
  exception_worker: { widenedTolerancePct: 0.03 },
  straight_through_settler: { minConfidence: 0.9, valueLimit: 150_000 },
  principal_reporter: { minEvidenceCoverage: 0.9 },
  budget_guardian: { warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 },
  evidence_chaser: { chaseDaysBefore: 5, escalateDaysBefore: 2 },
  deadline_shepherd: { reminderHours: 1 }
} as const satisfies Partial<Record<AgentKey, Record<string, number>>>;

export type DefaultedAgent = keyof typeof POLICY_DEFAULTS;

/** A policy value with its default (AgentPolicy.values is editable in the Agent console). */
export function policyValue(p: AgentPolicy, key: string, fallback: number): number {
  const v = p.values[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/** An enabled policy holding only the defaults, for callers that have no console record (e.g. a screen before the policies load). */
export function defaultAgentPolicy(agent: DefaultedAgent): AgentPolicy {
  return { id: `default-${agent}`, agent, enabled: true, values: { ...POLICY_DEFAULTS[agent] } };
}

export const SWITCHED_OFF = "Switched off in the Agent console.";

export interface DecisionBase {
  outcome: AgentOutcome;
  reasons: string[];
  policyApplied: Record<string, number | boolean>;
  escalatedTo: RoleKey | null;
}
