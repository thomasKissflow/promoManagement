// The Agent console (EXPERIENCE §4.9, ★ side trip): each agent's policy, its recent runs as stored records ("at the time
// of the run"), success and override rates computed from those runs, and Undo only where the services will do it.
import { planStanding, settlerReopen, settlesMoney, thresholdsFromPolicy } from "@/domain/engines";
import { AGENT_KEYS, AGENTS, type AgentKey, type AgentMeta, type AgentPolicy, type AgentRun, type ClaimLine, type Policy, type RoleKey, type World } from "@/domain/types";
import { formatAed, formatPct } from "@/lib/format";
import { DAY_MS } from "@/lib/time";
import { SUPPORTED_UNDO_KINDS } from "@/services/contracts";

export const CONSOLE_KEYS = ["agentRuns", "agentPolicies", "policies", "claims", "claimLines", "settlements", "disputes", "promotions", "claimPacks"] as const;
export type ConsoleSlice = Pick<World, (typeof CONSOLE_KEYS)[number]>;

export type FieldUnit = "share" | "aed" | "days" | "hours";

export interface PolicyField {
  key: string;
  label: string;
  unit: FieldUnit;
  /** Bounds in the stored unit (a share is 0..1). */
  min: number;
  max: number;
  help: string;
  /** "policy": the envelope thresholds, kept on the Policy record (M3); the services write both in one step. */
  source: "agent" | "policy";
}

const share = (key: string, label: string, help: string, min = 0, max = 1, source: PolicyField["source"] = "agent"): PolicyField => ({ key, label, unit: "share", min, max, help, source });

/** The thresholds and value limits the console edits, per agent (AI-CATALOGUE §2, POLICY_DEFAULTS). */
export const POLICY_FIELDS: Record<AgentKey, PolicyField[]> = {
  claim_intake: [share("minExtractionConfidence", "Acts alone from read confidence", "Below this, the claim goes to the Claims Analyst.", 0.5)],
  exception_worker: [share("widenedTolerancePct", "Widened amount tolerance", "An over-claim inside this is resolved and handed to the Settler.", 0, 0.1)],
  straight_through_settler: [
    share("minConfidence", "Clears from match confidence", "Below this, a person decides.", 0.5),
    { key: "valueLimit", label: "Value limit per line", unit: "aed", min: 0, max: 1_000_000, help: "Above it, a person decides the line.", source: "agent" }
  ],
  principal_reporter: [share("minEvidenceCoverage", "Evidence coverage to submit", "Below it, the draft says the analyst adds proof first.", 0.5)],
  next_cycle_planner: [share("maxEnvelopeShare", "Largest share of an envelope per draft", "A carried-forward mix above it is scaled down.", 0.05)],
  budget_guardian: [
    share("warnPct", "Warns from", "The envelope threshold every screen uses: attention from this share of the cap.", 0.5, 1.5, "policy"),
    share("holdPct", "Holds new drafts above", "The envelope threshold every screen uses: critical above this share.", 0.5, 1.5, "policy"),
    share("maxLineCutShare", "Most of a line it proposes moving", "So the line it takes from stays executable.", 0.1)
  ],
  evidence_chaser: [
    { key: "chaseDaysBefore", label: "Chases from", unit: "days", min: 1, max: 30, help: "Days before the window closes.", source: "agent" },
    { key: "escalateDaysBefore", label: "Escalates from", unit: "days", min: 0, max: 30, help: "No proof by then goes to Trade Marketing.", source: "agent" }
  ],
  deadline_shepherd: [{ key: "reminderHours", label: "Reminds before the deadline", unit: "hours", min: 1, max: 72, help: "Then it locks the window at the deadline.", source: "agent" }],
  rebate_accruer: []
};

export interface AgentAbout {
  trigger: string;
  /** What the model does, or null for a pure Rules agent. */
  ai: string | null;
  money: "settles" | "hands_off" | "never";
  undo: string;
}

export const AGENT_ABOUT: Record<AgentKey, AgentAbout> = {
  claim_intake: { trigger: "A document arrives: partner upload or the simulated email and WhatsApp inboxes", ai: "Reading the document", money: "never", undo: "Void the claim" },
  exception_worker: { trigger: "A line fails matching", ai: "Writing the reasoned note on an escalation", money: "hands_off", undo: "Reopen the line (no automatic undo yet)" },
  straight_through_settler: { trigger: "A line is matched, or the Exception Worker resolves one", ai: null, money: "settles", undo: "Reopen the cleared lines before finance review uses them" },
  principal_reporter: { trigger: "An activity ends with a posted round", ai: "Writing what the support bought", money: "never", undo: "Discard the draft pack" },
  next_cycle_planner: { trigger: "A review closes", ai: "Writing the rationale for the draft", money: "never", undo: "Discard the draft promotion" },
  budget_guardian: { trigger: "A draft changes an envelope", ai: "Explaining the proposal", money: "never", undo: "Release the hold" },
  evidence_chaser: { trigger: "Daily, and on the presenter's fast-forward", ai: null, money: "never", undo: "None: a nudge is a message" },
  deadline_shepherd: { trigger: "Daily while a readiness window is open", ai: null, money: "never", undo: "Reopen the window (admin; no automatic undo yet)" },
  rebate_accruer: { trigger: "The first catch-up of a month, and Run now on Rebates", ai: null, money: "never", undo: "None: a settlement is reviewed by a person before anything posts" }
};

export const MONEY_TEXT: Record<AgentAbout["money"], string> = {
  settles: "Clears lines for posting, by rules only; never posts",
  hands_off: "Money only through the Settler",
  never: "Never moves money"
};

export const ROLE_TO: Record<RoleKey, string> = {
  executive: "the Executive", claims: "the Claims Analyst", trade: "Trade Marketing", finance: "Commercial Finance", approver: "the Approver", field: "the Field Merchandiser", principal: "the brand owner", retail: "the retail partner", admin: "the Admin"
};

// ── Policy form ────────────────────────────────────────────────────────────────────────────────────────────────

/** The values the console shows: the Guardian's warn and hold shares come from the one Policy record (M3). */
export function currentValues(agent: AgentKey, p: AgentPolicy | undefined, policy: Policy | undefined): Record<string, number> {
  const values = { ...(p?.values ?? {}) };
  if (agent === "budget_guardian" && policy !== undefined) Object.assign(values, thresholdsFromPolicy(policy));
  return values;
}

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** A stored value as the input shows it: shares in percent, money in whole dirhams. */
export function toInput(f: PolicyField, v: number | undefined): string {
  if (v === undefined) return "";
  return f.unit === "share" ? String(round(v * 100, 2)) : String(v);
}

export const UNIT_SUFFIX: Record<FieldUnit, string> = { share: "%", aed: "AED", days: "days", hours: "hours" };

export interface ParsedPolicy {
  values: Record<string, number> | null;
  errors: Record<string, string>;
  changed: boolean;
}

/** Reads the form back to stored values, within each field's bounds, and the Guardian's warn at or under its hold. */
export function parsePolicy(agent: AgentKey, draft: Record<string, string>, current: Record<string, number>): ParsedPolicy {
  const errors: Record<string, string> = {};
  const values: Record<string, number> = {};
  for (const f of POLICY_FIELDS[agent]) {
    const raw = (draft[f.key] ?? "").trim().replace(/,/g, "");
    const n = raw === "" ? Number.NaN : Number(raw);
    const v = f.unit === "share" ? round(n / 100, 4) : n;
    const whole = f.unit !== "share";
    const shown = (x: number) => (f.unit === "share" ? `${round(x * 100, 2)}%` : f.unit === "aed" ? formatAed(x) : `${x} ${UNIT_SUFFIX[f.unit]}`);
    if (!Number.isFinite(n) || (whole && !Number.isInteger(n))) errors[f.key] = whole ? "Enter a whole number." : "Enter a number.";
    else if (v < f.min || v > f.max) errors[f.key] = `Between ${shown(f.min)} and ${shown(f.max)}.`;
    else values[f.key] = v;
  }
  if (agent === "budget_guardian" && values.warnPct !== undefined && values.holdPct !== undefined && values.warnPct > values.holdPct) errors.warnPct = "The warning must come at or before the hold.";
  const ok = Object.keys(errors).length === 0;
  const changed = ok && POLICY_FIELDS[agent].some((f) => values[f.key] !== current[f.key]);
  return { values: ok ? values : null, errors, changed };
}

/** A stored run's policy in words, in the units the console edits ("minConfidence 90% · valueLimit AED 150,000"). */
export function policyText(agent: AgentKey, applied: AgentRun["policyApplied"]): string {
  const fields = new Map(POLICY_FIELDS[agent].map((f) => [f.key, f]));
  return Object.entries(applied)
    .map(([k, v]) => {
      const f = fields.get(k);
      const label = f?.label ?? (k === "evidenceGate" ? "Evidence gate" : k);
      if (typeof v === "boolean") return `${label}: ${v ? "on" : "off"}`;
      if (f === undefined) return `${label}: ${v}`;
      return `${label}: ${f.unit === "share" ? formatPct(v, v * 100 === Math.round(v * 100) ? 0 : 1) : f.unit === "aed" ? formatAed(v) : `${v} ${UNIT_SUFFIX[f.unit]}`}`;
    })
    .join(" · ");
}

// ── Runs, rates and Undo ───────────────────────────────────────────────────────────────────────────────────────

export interface UndoState {
  /** True only for a supported kind whose target still allows it (the services would do it). */
  offered: boolean;
  /** Why not, for a run with an undo on record; null when there is nothing to say. */
  why: string | null;
}

const OPEN_DISPUTE = new Set(["raised", "with_retailer", "responded"]);
const decided = (l: ClaimLine) => l.acceptedAmount + l.disputedAmount + l.recoveredAmount + l.writtenOffAmount > 0;

/** Mirrors agents.undo in the services, so the console offers Undo only where it will be done (seeded void_claim undos are refused). */
export function undoState(run: AgentRun, w: Pick<World, "claims" | "claimLines" | "settlements" | "disputes" | "promotions" | "claimPacks">): UndoState {
  if (run.undo === null) return { offered: false, why: null };
  if (run.undoneAt !== null) return { offered: false, why: null };
  const { kind, target } = run.undo;
  if (!SUPPORTED_UNDO_KINDS.has(kind)) return { offered: false, why: "No automatic undo yet" };
  const no = (why: string): UndoState => ({ offered: false, why });
  switch (kind) {
    case "void_claim": {
      const c = w.claims.find((x) => x.id === target.id);
      if (c === undefined || c.status === "void") return no("The claim is already void");
      if (w.settlements.some((s) => s.claimId === c.id && settlesMoney(s))) return no("Its lines are settled; reverse the settlements first");
      if (w.disputes.some((d) => d.claimId === c.id && OPEN_DISPUTE.has(d.status))) return no("It has an open dispute");
      if (w.claimLines.some((l) => l.claimId === c.id && decided(l))) return no("Its lines already have decisions");
      return { offered: true, why: null };
    }
    case "reopen_line": {
      const r = settlerReopen(w, target);
      return "refused" in r ? no(r.refused.replace(/\.$/, "")) : { offered: true, why: null };
    }
    case "reverse_settlement": {
      const s = w.settlements.find((x) => x.id === target.id);
      if (s === undefined || s.status === "reversed" || s.postingSet?.parkStatus === "reversed") return no("Already reversed");
      if (s.postingSet !== undefined) return no(s.postingSet.parkStatus === "posted" ? "Posted to the ERP; reverse it there" : "A posting set: a send-back from posting approval reverses it");
      if (s.status !== "approved" || s.erpPosting !== "queued") return no("Posted to the ERP; reverse it there");
      return { offered: true, why: null };
    }
    case "discard_draft": {
      const promo = target.kind === "promotion" ? w.promotions.find((x) => x.id === target.id) : undefined;
      const status = promo !== undefined ? planStanding(promo) : target.kind === "claimPack" ? w.claimPacks.find((x) => x.id === target.id)?.status : undefined;
      return status === "draft" ? { offered: true, why: null } : no("No longer a draft");
    }
    case "release_hold": {
      const p = w.promotions.find((x) => x.id === target.id);
      return p?.hold ? { offered: true, why: null } : no("No longer held");
    }
    default:
      return no("No automatic undo yet");
  }
}

export const UNDO_LABEL: Record<string, string> = {
  void_claim: "Undo: void the claim",
  reopen_line: "Undo: reopen the cleared lines",
  reverse_settlement: "Undo: reverse the settlement",
  discard_draft: "Undo: discard the draft",
  release_hold: "Undo: release the hold"
};

export interface AgentStats {
  total: number;
  done: number;
  escalated: number;
  skipped: number;
  undone: number;
  /** Acted alone: done ÷ (done + escalated); null before any decision. */
  successRate: number | null;
  /** Overridden: undone by a person ÷ runs that acted alone; null before any. */
  overrideRate: number | null;
}

export function agentStats(runs: readonly AgentRun[]): AgentStats {
  const done = runs.filter((r) => r.outcome === "done").length;
  const escalated = runs.filter((r) => r.outcome === "escalated").length;
  const undone = runs.filter((r) => r.undoneAt !== null).length;
  return {
    total: runs.length,
    done,
    escalated,
    skipped: runs.filter((r) => r.outcome === "skipped").length,
    undone,
    successRate: done + escalated === 0 ? null : done / (done + escalated),
    overrideRate: done === 0 ? null : undone / done
  };
}

export interface AgentCard {
  key: AgentKey;
  meta: AgentMeta;
  about: AgentAbout;
  kind: "rules" | "ai+rules";
  policy: AgentPolicy | null;
  enabled: boolean;
  fields: PolicyField[];
  values: Record<string, number>;
  stats: AgentStats;
  /** Newest first, each with its Undo state. */
  runs: Array<{ run: AgentRun; undo: UndoState }>;
}

export interface ConsoleView {
  cards: AgentCard[];
  totals: { on: number; runs24h: number; done24h: number; escalated24h: number; undone: number; successRate: number | null };
}

const newestFirst = (a: AgentRun, b: AgentRun) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id);

export function consoleView(w: ConsoleSlice, asOf: string): ConsoleView {
  const cards = AGENT_KEYS.map((key): AgentCard => {
    const policy = w.agentPolicies.find((p) => p.agent === key) ?? null;
    const runs = w.agentRuns.filter((r) => r.agent === key).sort(newestFirst);
    return {
      key,
      meta: AGENTS[key],
      about: AGENT_ABOUT[key],
      kind: AGENTS[key].tag === "Rules" ? "rules" : "ai+rules",
      policy,
      enabled: policy?.enabled ?? true,
      fields: POLICY_FIELDS[key],
      values: currentValues(key, policy ?? undefined, w.policies[0]),
      stats: agentStats(runs),
      runs: runs.map((run) => ({ run, undo: undoState(run, w) }))
    };
  });
  const since = Date.parse(asOf) - DAY_MS;
  const recent = w.agentRuns.filter((r) => Date.parse(r.at) > since && r.at <= asOf);
  const all = agentStats(w.agentRuns);
  return {
    cards,
    totals: {
      on: cards.filter((c) => c.enabled).length,
      runs24h: recent.length,
      done24h: recent.filter((r) => r.outcome === "done").length,
      escalated24h: recent.filter((r) => r.outcome === "escalated").length,
      undone: all.undone,
      successRate: all.successRate
    }
  };
}

export const OUTCOME_LABEL: Record<AgentRun["outcome"], string> = { done: "Done", escalated: "Escalated", skipped: "Skipped" };

export function triggerText(t: AgentRun["trigger"]): string {
  if (t.kind === "manual") return t.event === "presenter.run_all" ? "Run all" : "Run now";
  if (t.kind === "clock") return t.event === "catch_up.first_open" ? "Morning catch-up" : "Clock";
  return "Event";
}
