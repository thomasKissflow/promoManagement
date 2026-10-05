// The pure mapper from an agent decision (2C engines, or agents/decisions for the two drafting agents) to the Agent Run
// record the services log (carry from 2C task 9). Reasons become the note, what the runtime did becomes the actions,
// confidence is stored as the code computed it at the time of the run, and every reason names stores, never slugs.
import type {
  ApprovalSlaDecision, ChaseAction, ChaserDecision, ExceptionDecision, GuardianDecision, IntakeDecision, ProofDueDecision, ProofOverdueDecision, ReworkRecheckDecision, SettlerDecision, SettlerFinanceVerdict, ShepherdDecision,
  StartConfirmDecision
} from "@/domain/engines";
import type { AgentKey, AgentRun, Id, RecordRef } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { hashString } from "@/lib/rng";
import type { PlannerDecision, ReporterDecision } from "./decisions";

/** An Agent Run before the services give it an id (logRun). */
export type NewAgentRun = Omit<AgentRun, "id" | "undoneAt">;

export interface RunContext {
  /** When the run was made (canonical Dubai time). */
  at: string;
  trigger: AgentRun["trigger"];
  /** Display names by record id (stores, people, partners, envelopes): reasons and actions name records, never slugs. */
  names: Readonly<Record<Id, string>>;
}

/** What the runtime did with one store of an Evidence Chaser decision. */
export interface ChaserStoreResult {
  storeId: Id;
  action: ChaseAction;
  /** The visit nudged or planned, or the one the decision named. */
  visitId: Id | null;
  merchandiserId: Id | null;
  result: "nudged" | "planned" | "escalated" | "not_planned";
  reason: string;
}

export type AgentDecisionInput =
  | { agent: "claim_intake"; decision: IntakeDecision; document: string; partnerId: Id; claimId: Id | null; lineIds: Id[] }
  | {
      agent: "exception_worker";
      decision: ExceptionDecision;
      /** What the Straight-Through Settler did with a resolved line in the same run (I-2); null when not resolved. */
      handoff: { outcome: "cleared"; amount: number } | { outcome: "escalated" } | { outcome: "settler_off" } | null;
    }
  /** `cleared`: the line decision of record the Settler wrote (D55: it clears for posting; it never settles or posts). */
  | { agent: "straight_through_settler"; decision: SettlerDecision; claimId: Id; cleared: { amount: number; at: string } | null; handedOffBy: "exception_worker" | null }
  | { agent: "principal_reporter"; decision: ReporterDecision; promotionName: string; principalId: Id; claimPackId: Id | null }
  | { agent: "next_cycle_planner"; decision: PlannerDecision; draftId: Id | null }
  | { agent: "budget_guardian"; decision: GuardianDecision; promotionId: Id; hold: "held" | "released" | null }
  | { agent: "evidence_chaser"; decision: ChaserDecision; applied: ChaserStoreResult[] }
  | { agent: "deadline_shepherd"; decision: ShepherdDecision; partnerId: Id; readinessIds: Id[] }
  /**
   * The approval SLA (rebase T2.4): "moved" when the level was submitted into its overdue twin in this session (P4, F2),
   * "soft" when the session could not move it and the escalation was notified instead; `stage` is where it stands after.
   */
  | { agent: "deadline_shepherd"; move: "approval_sla"; decision: ApprovalSlaDecision; mode: "moved" | "soft"; notified: number; stage: string }
  /** The start-date confirmation (rebase T2.4): Approved → on, with Activity_Status Confirmed In Progress. */
  | { agent: "deadline_shepherd"; move: "start_confirm"; decision: StartConfirmDecision; stage: string; asPerson: string; refused?: string }
  | Phase3AgentInput;

/**
 * The Phase 3 moves on the trade activity (rebase T3.4, D29, D55): the Settler completes finance review with Send to
 * posting within its limits (it clears, it never posts), its ERP watch completes ACT.ERP when the simulated references
 * return, and the Exception Queue Worker re-checks a finance rework arm before it returns.
 */
export type Phase3AgentInput =
  | { agent: "straight_through_settler"; move: "finance_review"; activityId: Id; verdict: SettlerFinanceVerdict; amount: number; stage: string; policyApplied: Record<string, number | boolean>; asPerson: string }
  | { agent: "straight_through_settler"; move: "erp_watch"; activityId: Id; erpNumbers: string; stage: string }
  | { agent: "exception_worker"; move: "rework_recheck"; decision: ReworkRecheckDecision }
  /** Claim Intake reads a deduction from its channel (T3.4b, D36): created at Intake, matching is next. */
  | { agent: "claim_intake"; move: "deduction_intake"; decision: IntakeDecision; document: string; channel: string; partnerId: Id; claimId: Id | null; lineIds: Id[] }
  /** The Evidence Chaser's nudge on Proof_Due_Date (zero lead time): the initiator, through the proof_due notice rule. */
  | { agent: "evidence_chaser"; move: "proof_due"; decision: ProofDueDecision; notified: number }
  /** The Deadline Shepherd's move EXEC → EXEC_LATE once Proof_Due_Date has passed (refused: the session could not move it). */
  | { agent: "deadline_shepherd"; move: "proof_overdue"; decision: ProofOverdueDecision; stage: string; refused?: string };

const PHASE3_MOVES = new Set(["finance_review", "erp_watch", "rework_recheck", "deduction_intake", "proof_due", "proof_overdue"]);
const isPhase3 = (i: AgentDecisionInput): i is Phase3AgentInput => "move" in i && PHASE3_MOVES.has(i.move);

/** The Agent Run for a Phase 3 move (idempotent on the activity, the move and what it decided). */
export function phase3Run(input: Phase3AgentInput, ctx: RunContext): NewAgentRun {
  const name = (id: Id) => ctx.names[id] ?? id;
  const common = { at: ctx.at, trigger: ctx.trigger, model: null, tokens: null, confidence: null, undo: null } as const;
  switch (input.move) {
    case "finance_review":
      return {
        ...common,
        agent: "straight_through_settler",
        policyApplied: input.policyApplied,
        outcome: "done",
        escalatedTo: null,
        note: nameRecords(input.verdict.reasons.join(" "), ctx.names),
        inputs: { activityId: input.activityId, decision: "send_to_posting", amount: input.amount },
        actions: [
          `Completed finance review of ${name(input.activityId)} with Send to posting, in ${input.asPerson}'s session (M1, one-account demo)`,
          `Cleared ${formatAed(input.amount, { fils: true })} for posting: now at ${input.stage}`,
          "Posting approval stays with Commercial Finance (D29): the Settler never approves or posts"
        ],
        recordsTouched: [ref("promotion", input.activityId)],
        idempotencyKey: `straight_through_settler:${input.activityId}:finance_review:${fingerprint([input.amount])}`
      };
    case "erp_watch":
      return {
        ...common,
        agent: "straight_through_settler",
        policyApplied: {},
        outcome: "done",
        escalatedTo: null,
        note: `The simulated ERP references for ${name(input.activityId)} came back: ${input.erpNumbers}.`,
        inputs: { activityId: input.activityId },
        actions: [`Completed ERP posting on ${name(input.activityId)} (Simulated ERP)`, `Now at ${input.stage}`],
        recordsTouched: [ref("promotion", input.activityId)],
        idempotencyKey: `straight_through_settler:${input.activityId}:erp_watch`
      };
    case "rework_recheck": {
      const d = input.decision;
      const arm = d.arm === "ACT.FIN_PROOF" ? "proof rework" : "master data correction";
      return {
        ...common,
        agent: "exception_worker",
        policyApplied: d.policyApplied,
        outcome: d.outcome,
        escalatedTo: d.escalatedTo,
        note: nameRecords(d.reasons.join(" "), ctx.names),
        inputs: { activityId: d.activityId, arm: d.arm, ready: d.ready, open: d.issues.length },
        actions: d.ready
          ? [`Re-checked the ${arm} on ${name(d.activityId)}: ${plural(d.checked, "item", "items")} looked at, nothing still open`, "Cleared it to return to finance review"]
          : [`Re-checked the ${arm} on ${name(d.activityId)}: ${plural(d.issues.length, "thing is", "things are")} still open`, "Kept it with the initiator"],
        recordsTouched: [ref("promotion", d.activityId)],
        idempotencyKey: `exception_worker:${d.activityId}:${d.arm}:${d.ready ? "ready" : fingerprint(d.issues)}`
      };
    }
    case "deduction_intake": {
      const i = input.decision;
      const read = `Read ${plural(input.lineIds.length, "line", "lines")} from ${input.document} (${input.channel})`;
      return {
        ...common,
        agent: "claim_intake",
        policyApplied: i.policyApplied,
        outcome: i.outcome,
        escalatedTo: i.escalatedTo,
        note: nameRecords(i.reasons.join(" "), ctx.names),
        confidence: i.confidence,
        inputs: { document: input.document, channel: input.channel, partnerId: input.partnerId, lines: input.lineIds.length },
        actions: i.action === "create" ? [read, "Created the deduction at Intake", "Handed it to matching (rules, on its record)"] : i.action === "escalate" ? [read, "Created the deduction at Intake", "Escalated the reasons to the Claims Analyst"] : ["Left the document in its channel for the Claims Analyst"],
        recordsTouched: input.claimId === null ? [] : [ref("claim", input.claimId), ...input.lineIds.map((id) => ref("claimLine", id))],
        undo: input.claimId === null ? null : { kind: "void_claim", target: ref("claim", input.claimId) },
        idempotencyKey: `claim_intake:${input.claimId ?? input.document}`
      };
    }
    case "proof_due": {
      const d = input.decision;
      return {
        ...common,
        agent: "evidence_chaser",
        policyApplied: d.policyApplied,
        outcome: d.outcome,
        escalatedTo: d.escalatedTo,
        note: d.reasons.join(" "),
        inputs: { activityId: d.activityId, due: d.due, daysLeft: d.daysLeft },
        actions: [`Nudged the initiator of ${name(d.activityId)}: proof due ${d.due.slice(0, 10)} (${plural(input.notified, "notice", "notices")}, in-app and simulated email)`, "The move to Proof overdue is the Deadline Shepherd's"],
        recordsTouched: [ref("promotion", d.activityId)],
        idempotencyKey: `evidence_chaser:${d.activityId}:proof_due:${d.due.slice(0, 10)}`
      };
    }
    case "proof_overdue": {
      const d = input.decision;
      return {
        ...common,
        agent: "deadline_shepherd",
        policyApplied: d.policyApplied,
        outcome: input.refused === undefined ? d.outcome : "escalated",
        escalatedTo: input.refused === undefined ? d.escalatedTo : "trade",
        note: input.refused === undefined ? d.reasons.join(" ") : `Could not move ${name(d.activityId)}: ${input.refused}`,
        inputs: { activityId: d.activityId, due: d.due },
        actions: input.refused === undefined ? [`Moved ${name(d.activityId)} to Proof overdue: now at ${input.stage}`, "The claim cap still applies"] : [`Left ${name(d.activityId)} at ${input.stage}`],
        recordsTouched: [ref("promotion", d.activityId)],
        idempotencyKey: `deadline_shepherd:${d.activityId}:proof_overdue${input.refused === undefined ? "" : ":refused"}`
      };
    }
  }
}

const ref = (kind: RecordRef["kind"], id: Id): RecordRef => ({ kind, id });
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
const day = (ctx: RunContext) => ctx.at.slice(0, 10);

/** Store slugs ("st-pg-marina") in a sentence become the store's name ("Palmgate Marina"). */
export function nameRecords(text: string, names: Readonly<Record<Id, string>>): string {
  return text.replace(/\bst-[a-z0-9]+(?:-[a-z0-9]+)*/g, (id) => names[id] ?? id);
}

/** A short, stable fingerprint of what a run decided, so the same decision is logged once (logRun is idempotent on the key). */
export function fingerprint(parts: readonly (string | number | null)[]): string {
  return hashString(parts.map((p) => String(p)).join("|")).toString(36);
}

/** The Budget Guardian's decision as a comparable key: its action, the line it proposes moving from and the amount. */
export function guardianFingerprint(action: string, lineId: Id | null, amount: number | null): string {
  return `${action}|${lineId ?? "-"}|${amount ?? 0}`;
}

export function toAgentRun(input: AgentDecisionInput, ctx: RunContext): NewAgentRun {
  if (isPhase3(input)) return phase3Run(input, ctx);
  const name = (id: Id) => ctx.names[id] ?? id;
  const note = (reasons: readonly string[]) => nameRecords(reasons.join(" "), ctx.names);
  const common = { at: ctx.at, trigger: ctx.trigger, model: null, tokens: null } as const;
  const d = input.decision;
  const base = { ...common, policyApplied: d.policyApplied, outcome: d.outcome, escalatedTo: d.escalatedTo, note: note(d.reasons) };

  switch (input.agent) {
    case "claim_intake": {
      const i = input.decision;
      const read = `Read ${plural(input.lineIds.length, "line", "lines")} from ${input.document}`;
      const actions =
        i.action === "create" ? [read, "Created the claim and linked the promotion", "Handed the lines to matching"]
        : i.action === "escalate" ? [read, "Created the claim without matching", "Escalated to the Claims Analyst"]
        : ["Left the document for the Claims Analyst"];
      return {
        ...base,
        agent: "claim_intake",
        inputs: { document: input.document, partnerId: input.partnerId, lines: input.lineIds.length },
        actions,
        recordsTouched: input.claimId === null ? [] : [ref("claim", input.claimId), ...input.lineIds.map((id) => ref("claimLine", id))],
        confidence: i.confidence,
        undo: input.claimId === null ? null : { kind: "void_claim", target: ref("claim", input.claimId) },
        idempotencyKey: `claim_intake:${input.claimId ?? input.document}`
      };
    }
    case "exception_worker": {
      const e = input.decision;
      const actions: string[] = [];
      if (e.outcome === "escalated") {
        actions.push("Re-checked with alternate keys and the widened tolerance");
        actions.push(e.duplicateOfLineId !== null ? `Flagged a duplicate of ${e.duplicateOfLineId}` : "Still unresolved");
        actions.push("Escalated to the Claims Analyst with the rule reasons (the AI note is written when the line is opened)");
      } else if (e.outcome === "done") {
        actions.push(e.resolution === "alternate_key" ? `Re-keyed to ${e.promotionLineIds.join(", ")}` : e.resolution === "widened_tolerance" ? "Resolved within the widened tolerance" : "Every check passes on a re-check");
        const h = input.handoff;
        if (h?.outcome === "cleared") actions.push(`Handed to the Straight-Through Settler, which cleared ${formatAed(h.amount, { fils: true })} for posting`);
        else if (h?.outcome === "escalated") actions.push("Handed to the Straight-Through Settler, which escalated it to the Claims Analyst");
        else if (h?.outcome === "settler_off") actions.push("The Straight-Through Settler is switched off, so the line stays with the Claims Analyst");
      }
      return {
        ...base,
        agent: "exception_worker",
        inputs: { claimLineId: e.claimLineId, resolution: e.resolution, handoff: input.handoff?.outcome ?? null },
        actions,
        recordsTouched: [ref("claimLine", e.claimLineId)],
        confidence: e.confidence,
        // The line the Settler cleared after this hand-off is reopened from the Settler's run.
        undo: null,
        // An escalation keeps the seed's key form, so a line already escalated overnight is not escalated again.
        idempotencyKey: e.outcome === "escalated" ? `exception_worker:${e.claimLineId}` : `exception_worker:${e.claimLineId}:${e.outcome}:${input.handoff?.outcome ?? "none"}`
      };
    }
    case "straight_through_settler": {
      const s = input.decision;
      const cl = input.cleared;
      const actions =
        s.action === "settle" && cl !== null
          ? [`Cleared ${formatAed(cl.amount, { fils: true })} on ${s.claimLineId} for posting (the line decision of record)`, "Left posting to finance review and Commercial Finance's posting approval (D29)"]
          : s.action === "escalate" ? [`Escalated ${s.claimLineId} to the Claims Analyst`] : ["Left the line as it is"];
      return {
        ...base,
        agent: "straight_through_settler",
        trigger: input.handedOffBy === "exception_worker" ? { kind: "event", event: "exception.resolved" } : ctx.trigger,
        inputs: { claimId: input.claimId, claimLineId: s.claimLineId, amount: s.amount },
        actions,
        recordsTouched: [ref("claimLine", s.claimLineId)],
        confidence: s.confidence,
        undo: cl === null ? null : { kind: "reopen_line", target: ref("claimLine", s.claimLineId) },
        idempotencyKey: cl === null ? `straight_through_settler:${s.claimLineId}` : `straight_through_settler:${s.claimLineId}:cleared:${cl.at}`
      };
    }
    case "principal_reporter": {
      const r = input.decision;
      const pack = input.claimPackId;
      return {
        ...base,
        agent: "principal_reporter",
        inputs: { principalId: input.principalId, promotionId: r.promotionId, amount: r.amount, evidenceCoverage: r.evidenceCoverage },
        actions: pack === null ? ["Drafted nothing"] : ["Built spend by mechanic", "Collected the evidence gallery", `Drafted claim pack ${pack} for ${input.promotionName}`, "Narrative: written by the model when the pack is opened"],
        recordsTouched: pack === null ? [ref("promotion", r.promotionId)] : [ref("claimPack", pack), ref("promotion", r.promotionId)],
        confidence: null,
        undo: pack === null ? null : { kind: "discard_draft", target: ref("claimPack", pack) },
        idempotencyKey: `principal_reporter:${r.promotionId}:${pack ?? `${r.outcome}:${day(ctx)}`}`
      };
    }
    case "next_cycle_planner": {
      const p = input.decision;
      const draft = input.draftId;
      const actions =
        draft !== null
          ? ["Ranked the reviewed mechanics by incremental cases per AED 1,000", `Fitted the mix inside ${name(p.envelopeId ?? "")} and next year's window`, `Created draft ${draft} for Trade Marketing`, "Rationale: written by the model when the draft is opened"]
          : p.action === "escalate" ? ["Looked for an approved envelope and a mix worth repeating", "Escalated to Trade Marketing"] : ["Drafted nothing"];
      return {
        ...base,
        agent: "next_cycle_planner",
        trigger: { kind: ctx.trigger.kind, event: ctx.trigger.kind === "manual" ? ctx.trigger.event : "review.closed" },
        inputs: { sourcePromotionId: p.sourcePromotionId, scorecardId: p.scorecardId, envelopeId: p.envelopeId, plannedSpend: p.plannedSpend },
        actions,
        recordsTouched: [...(draft === null ? [] : [ref("promotion", draft)]), ref("scorecard", p.scorecardId), ref("promotion", p.sourcePromotionId)],
        confidence: null,
        undo: draft === null ? null : { kind: "discard_draft", target: ref("promotion", draft) },
        idempotencyKey: `next_cycle_planner:${p.scorecardId}:${draft ?? `${p.action}:${p.envelopeId ?? "none"}`}`
      };
    }
    case "budget_guardian": {
      const g = input.decision;
      const pct = `${Math.round(g.utilisationWithPlan * 100)}%`;
      const actions: string[] = [];
      if (g.action === "hold") actions.push(`Held the draft: envelope at ${pct} with it`);
      else if (g.action === "warn") actions.push(`Warned: envelope at ${pct} with this draft`);
      else actions.push(`The envelope is at ${pct} with this draft`);
      if (g.proposal !== null) actions.push(`Proposed moving ${formatAed(g.proposal.amount)} from ${g.proposal.lineId}`);
      if (input.hold === "released") actions.push("Released the hold: the plan is back under the hold share");
      const touched = [ref("promotion", input.promotionId), ref("envelope", g.envelopeId), ...(g.proposal === null ? [] : [ref("promotionLine", g.proposal.lineId)])];
      const fp = guardianFingerprint(input.hold === "released" && g.action === "none" ? "release" : g.action, g.proposal?.lineId ?? null, g.proposal?.amount ?? null);
      return {
        ...base,
        agent: "budget_guardian",
        // Releasing a hold is the Guardian acting alone; a warning or a hold goes to Commercial Finance.
        outcome: g.action === "none" ? "done" : g.outcome,
        inputs: { envelopeId: g.envelopeId, draft: input.promotionId, action: g.action, utilisation: g.utilisationWithPlan, fingerprint: fp },
        actions,
        recordsTouched: touched,
        confidence: null,
        undo: input.hold === "held" ? { kind: "release_hold", target: ref("promotion", input.promotionId) } : null,
        note: input.hold === "released" && g.action === "none" ? note([...g.reasons, "The hold is released."]) : base.note,
        idempotencyKey: `budget_guardian:${input.promotionId}:${fp}:${input.hold ?? "none"}`
      };
    }
    case "evidence_chaser": {
      const c = input.decision;
      const store = (id: Id) => name(id);
      const actions = input.applied.map((a) => {
        const who = a.merchandiserId === null ? "the merchandiser" : name(a.merchandiserId);
        if (a.result === "nudged") return `Pinned a nudge for ${who}: ${store(a.storeId)}, ${a.reason.charAt(0).toLowerCase()}${a.reason.slice(1)}`;
        if (a.result === "planned") return `Planned a visit to ${store(a.storeId)} for ${who}: ${a.reason.charAt(0).toLowerCase()}${a.reason.slice(1)}`;
        if (a.result === "escalated") return `Escalated ${store(a.storeId)} to Trade Marketing: ${a.reason}`;
        return `Could not plan a visit to ${store(a.storeId)}: ${a.reason}`;
      });
      const visits = [...new Set(input.applied.flatMap((a) => (a.visitId === null ? [] : [a.visitId])))];
      return {
        ...base,
        agent: "evidence_chaser",
        inputs: { promotionId: c.promotionId, storesWithoutProof: c.stores.length, daysLeft: c.daysLeft },
        actions,
        recordsTouched: [ref("promotion", c.promotionId), ...visits.map((id) => ref("storeVisit", id))],
        // The note says what the Chaser acted on, store by store (the decision may also name stores it left as they are).
        note: input.applied.map((a) => `${store(a.storeId)}: ${a.reason}`).join(" "),
        confidence: null,
        undo: null,
        idempotencyKey: `evidence_chaser:${c.promotionId}:${day(ctx)}:${fingerprint(input.applied.flatMap((a) => [a.storeId, a.result]))}`
      };
    }
    case "deadline_shepherd": {
      if ("move" in input && input.move === "approval_sla") {
        const sla = input.decision;
        return {
          ...base,
          agent: "deadline_shepherd",
          inputs: { promotionId: sla.promotionId, level: sla.level ?? 0, dueAt: sla.dueAt ?? "" },
          actions:
            input.mode === "moved"
              ? [`Set SLA_Breached_L${sla.level ?? ""} and submitted ${name(sla.promotionId)} into the overdue step: now at ${input.stage}`, `Notified ${plural(input.notified, "person", "people")} (escalation and the level's approvers)`]
              : [`Could not move ${name(sla.promotionId)} in this session (not the current assignee)`, `Soft escalation: notified ${plural(input.notified, "person", "people")} instead`],
          recordsTouched: [ref("promotion", sla.promotionId)],
          confidence: null,
          undo: null,
          idempotencyKey: `deadline_shepherd:${sla.promotionId}:sla:L${sla.level ?? 0}:${input.mode}`
        };
      }
      if ("move" in input && input.move === "start_confirm") {
        const sc = input.decision;
        return {
          ...base,
          agent: "deadline_shepherd",
          inputs: { promotionId: sc.promotionId },
          actions:
            input.refused !== undefined
              ? [`Could not confirm ${name(sc.promotionId)} in this session for ${input.asPerson}: ${input.refused}`, `Left it at ${input.stage} for the step's holder`]
              : sc.held === true
                ? [`Kept the customer's hold and submitted ${name(sc.promotionId)} for ${input.asPerson}: now at ${input.stage}`]
                : [`Set Activity_Status to Confirmed In Progress and submitted ${name(sc.promotionId)} for ${input.asPerson}: now at ${input.stage}`],
          recordsTouched: [ref("promotion", sc.promotionId)],
          confidence: null,
          undo: null,
          idempotencyKey: `deadline_shepherd:${sc.promotionId}:start_confirm${input.refused !== undefined ? ":refused" : ""}`
        };
      }
      const sh = input.decision;
      const stores = sh.nonResponderStoreIds.map(name);
      const actions: string[] = [];
      if (sh.action === "lock") actions.push("Locked the readiness window");
      if (sh.action === "remind") actions.push(`Reminded ${name(input.partnerId)}: ${plural(stores.length, "store has", "stores have")} not confirmed quantities (simulated message)`);
      if (sh.action !== "none") actions.push(`Listed the non-responders: ${stores.join(", ")}`);
      if (sh.criticalMissingStoreIds.length > 0) actions.push(`Escalated ${sh.criticalMissingStoreIds.map(name).join(", ")} (tier A) to Trade Marketing`);
      return {
        ...base,
        agent: "deadline_shepherd",
        inputs: { promotionId: sh.promotionId, unconfirmedStores: stores.length, action: sh.action },
        actions,
        recordsTouched: [ref("promotion", sh.promotionId), ...input.readinessIds.map((id) => ref("storeReadiness", id))],
        confidence: null,
        // Reopening a window is an admin action with no automatic undo yet.
        undo: null,
        idempotencyKey: `deadline_shepherd:${sh.promotionId}:${day(ctx)}:${sh.action}`
      };
    }
    default: {
      const unknown: never = input;
      throw new Error(`Unknown agent ${String((unknown as { agent: AgentKey }).agent)}`);
    }
  }
}

