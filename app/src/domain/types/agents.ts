import type { Actor, AgentKey, Id, IsoDateTime, RecordRef, RoleKey } from "./common";

/** Whether an AI text is live, an honest preview, out of date or unavailable (the AiCard footer states). */
export type AiState = "ready" | "preview" | "stale" | "unavailable";

export type { AgentKey };

export interface AgentMeta {
  key: AgentKey;
  name: string;
  tag: "AI + rules" | "Rules + AI explanation" | "Rules";
  escalatesTo: RoleKey;
}

/** The eight agents (AI-CATALOGUE §2). */
export const AGENTS: Record<AgentKey, AgentMeta> = {
  claim_intake: { key: "claim_intake", name: "Claim Intake", tag: "AI + rules", escalatesTo: "claims" },
  exception_worker: { key: "exception_worker", name: "Exception Queue Worker", tag: "Rules + AI explanation", escalatesTo: "claims" },
  straight_through_settler: { key: "straight_through_settler", name: "Straight-Through Settler", tag: "Rules", escalatesTo: "claims" },
  principal_reporter: { key: "principal_reporter", name: "Principal Reporter", tag: "AI + rules", escalatesTo: "claims" },
  next_cycle_planner: { key: "next_cycle_planner", name: "Next-Cycle Planner", tag: "AI + rules", escalatesTo: "trade" },
  budget_guardian: { key: "budget_guardian", name: "Budget Guardian", tag: "Rules + AI explanation", escalatesTo: "finance" },
  evidence_chaser: { key: "evidence_chaser", name: "Evidence Chaser", tag: "Rules", escalatesTo: "trade" },
  deadline_shepherd: { key: "deadline_shepherd", name: "Deadline Shepherd", tag: "Rules", escalatesTo: "trade" },
  // Rebase Phase 5: runs from Rebates (Run now) and on the first catch-up of a month; its work is the accruals and
  // settlements it writes and its activity rows (PG Agent has no list item for it, so it logs no PG Agent Run, D136).
  rebate_accruer: { key: "rebate_accruer", name: "Rebate Accruer", tag: "Rules", escalatesTo: "finance" }
};
/** The eight agents of the agent runtime and console (AI-CATALOGUE §2); the Rebate Accruer runs from Rebates (D136). */
export const AGENT_KEYS: AgentKey[] = ["claim_intake", "exception_worker", "straight_through_settler", "principal_reporter", "next_cycle_planner", "budget_guardian", "evidence_chaser", "deadline_shepherd"];

export interface AgentPolicy {
  id: Id;
  agent: AgentKey;
  enabled: boolean;
  /** Thresholds and value limits, editable in the Agent console. */
  values: Record<string, number>;
}

export type UndoKind = "void_claim" | "reopen_line" | "reverse_settlement" | "discard_draft" | "release_hold" | "reopen_window";

/** One agent action: the Agent Run log record (AI-CATALOGUE §2). Append-only; undo sets undoneAt. */
export interface AgentRun {
  id: Id;
  agent: AgentKey;
  trigger: { kind: "event" | "clock" | "manual"; event: string };
  inputs: Record<string, string | number | boolean | null>;
  actions: string[];
  recordsTouched: RecordRef[];
  policyApplied: Record<string, number | boolean>;
  /** Computed by code when the run was made (a stored decision, not re-derived). */
  confidence: number | null;
  outcome: "done" | "escalated" | "skipped";
  escalatedTo: RoleKey | null;
  undo: { kind: UndoKind; target: RecordRef } | null;
  undoneAt: IsoDateTime | null;
  model: string | null;
  tokens: number | null;
  idempotencyKey: string;
  at: IsoDateTime;
  note: string;
}

export type AiOutputKind =
  | "claim_extraction_note"
  | "match_explanation"
  | "dispute_letter"
  | "approval_brief"
  | "funds_risk_note"
  | "forecast_narrative"
  | "review_verdict"
  | "next_cycle_rationale"
  | "claim_pack_narrative"
  | "photo_check_note"
  | "terms_text"
  | "reallocation_note"
  | "voice_update";

/** AI text stored on its record (spec §3: the demo never depends on a live call). Numbers inside are inserted by code. */
export interface AiOutput {
  id: Id;
  kind: AiOutputKind;
  recordRef: RecordRef;
  /** The AiCard tags (AI-CATALOGUE §0): "AI + rules" when code decided and the model explains. */
  tag: "AI" | "AI + rules";
  state: AiState;
  model: string;
  basis: string;
  generatedAt: IsoDateTime;
  text: string;
  textAr: string | null;
  /**
   * Present when the text came from a live model call in this app (Phase 7): what it cost, and the fingerprint of the
   * computed facts it was written from, so a screen reuses it only while those facts still hold.
   */
  live?: { factsKey: string; inputTokens: number; outputTokens: number; latencyMs: number };
}

/** Append-only activity log (BR14). */
export interface ActivityEntry {
  id: Id;
  at: IsoDateTime;
  actor: Actor;
  /** Dotted verb, e.g. "promotion.submitted". */
  action: string;
  recordRef: RecordRef;
  summary: string;
  note: string | null;
}

export interface AiConversation {
  id: Id;
  personId: Id;
  startedAt: IsoDateTime;
  turns: Array<{ at: IsoDateTime; from: "user" | "ai"; text: string }>;
}

export interface AiSettings {
  id: Id;
  model: string;
  liveModel: string;
  /** Whether a key is configured; the key itself never enters the UI. */
  keyStatus: "configured" | "not_configured";
  dailyCallCap: number;
  features: Record<string, boolean>;
}
