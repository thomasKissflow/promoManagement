// Demo writes for stored AI outputs, reviews, agent runs and policies, and the raw activity log.
import { AGENTS, RECORD_KIND_COLLECTION, type ClaimLine, type Dispute, type RecordRef, type TradeActivity, type World } from "@/domain/types";
import type { ActivityApi, AgentsApi, LearningApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse } from "./support";
import { planStanding, settlerReopen, settlesMoney } from "@/domain/engines";
import { enterStage } from "../legacyStage";
import { refreshClaimStatus, refuseOnPostingSet } from "./writes-money";
import type { WriteStore } from "./store";

function resolves(w: World, ref: RecordRef): boolean {
  return (w[RECORD_KIND_COLLECTION[ref.kind]] as Array<{ id: string }>).some((r) => r.id === ref.id);
}

/** For undo kinds with no compensating action yet (SUPPORTED_UNDO_KINDS lists the ones that work). */
const NO_UNDO = "This action has no automatic undo yet.";
const OPEN_DISPUTE = new Set<Dispute["status"]>(["raised", "with_retailer", "responded"]);

export function learningWrites(s: WriteStore): Pick<LearningApi, "saveAiOutput" | "finaliseScorecard"> {
  return {
    saveAiOutput: async (input, by) =>
      s.write(["aiOutputs"], (w) => {
        if (!resolves(w, input.recordRef)) must(undefined, `${input.recordRef.kind} ${input.recordRef.id}`);
        mustIso(input.generatedAt, "generation time");
        const o = { ...input, id: nextNumber(w.aiOutputs.map((x) => x.id), "AI-N-") };
        w.aiOutputs.push(o);
        log(w, s.nowIso(), by, "ai.saved", input.recordRef, `Stored AI ${input.kind.replace(/_/g, " ")}`);
        return copyOf(o);
      }),
    finaliseScorecard: async (id, input) =>
      s.write(["scorecards"], (w) => {
        const sc = must(w.scorecards.find((x) => x.id === id), `Scorecard ${id}`);
        if (sc.status !== "draft") refuse(`${id} is already final.`);
        Object.assign(sc, { status: "final", finalisedAt: s.nowIso(), finalisedById: input.byPersonId });
        log(w, s.nowIso(), human(input.byPersonId), "scorecard.finalised", { kind: "scorecard", id }, "Review finalised");
        return copyOf(sc);
      })
  };
}

export function agentWrites(s: WriteStore): Pick<AgentsApi, "updatePolicy" | "logRun" | "undo"> {
  return {
    updatePolicy: async (id, input) =>
      s.write(["agentPolicies", "policies"], (w) => {
        const p = must(w.agentPolicies.find((x) => x.id === id), `Agent policy ${id}`);
        const values = input.values ?? {};
        for (const [k, v] of Object.entries(values)) {
          if (!(k in p.values)) invalid(`The ${AGENTS[p.agent].name} policy has no value called ${k}.`);
          if (typeof v !== "number" || !Number.isFinite(v) || v < 0) invalid(`${k} must be a number of zero or more.`);
        }
        const merged = { ...p.values, ...values };
        if (p.agent === "budget_guardian" && merged.warnPct > merged.holdPct) invalid("The warning share must not be above the hold share.");
        if (input.enabled !== undefined) p.enabled = input.enabled;
        if (input.catchUp !== undefined) merged.catchUp = input.catchUp ? 1 : 0;
        p.values = merged;
        // M3: the Guardian's warn and hold shares ARE the envelope thresholds; keep the one Policy record in step.
        if (p.agent === "budget_guardian" && ("warnPct" in values || "holdPct" in values)) for (const pol of w.policies) Object.assign(pol, { envelopeWarnPct: merged.warnPct, envelopeHoldPct: merged.holdPct });
        const name = AGENTS[p.agent].name;
        const summary =
          input.catchUp !== undefined && input.values === undefined && input.enabled === undefined
            ? `${input.catchUp ? "Put" : "Took"} the ${name} ${input.catchUp ? "in" : "out of"} the morning catch-up`
            : input.values === undefined && input.enabled !== undefined
              ? `Switched the ${name} ${input.enabled ? "on" : "off"}`
              : `Updated the ${name} policy`;
        log(w, s.nowIso(), human(input.byPersonId), "agent.policy_updated", { kind: "agentPolicy", id }, summary);
        return copyOf(p);
      }),
    logRun: async (input) => {
      const existing = s.world().agentRuns.find((r) => r.idempotencyKey === input.idempotencyKey);
      if (existing !== undefined) return copyOf(existing);
      return s.write(["agentRuns"], (w) => {
        mustIso(input.at, "run time");
        const run = { ...input, id: nextNumber(w.agentRuns.map((r) => r.id), "AR-N-"), undoneAt: null };
        w.agentRuns.push(run);
        log(w, s.nowIso(), { kind: "agent", agent: input.agent }, `agent.${input.outcome}`, { kind: "agentRun", id: run.id }, input.note);
        return copyOf(run);
      });
    },
    undo: async (runId, input) =>
      s.write(["agentRuns", "claims", "claimLines", "settlements", "creditNotes", "promotions", "claimPacks"], (w) => {
        const run = must(w.agentRuns.find((r) => r.id === runId), `Agent run ${runId}`);
        if (run.undo === null) refuse("This agent action cannot be undone.");
        if (run.undoneAt !== null) refuse("This agent action has already been undone.");
        const { kind, target } = run.undo;
        switch (kind) {
          case "void_claim": {
            const claim = must(w.claims.find((c) => c.id === target.id), `Claim ${target.id}`);
            if (w.settlements.some((st) => st.claimId === claim.id && settlesMoney(st))) refuse("Reverse the settlements on this claim first.");
            if (w.disputes.some((d) => d.claimId === claim.id && OPEN_DISPUTE.has(d.status))) refuse(`${claim.id} has an open dispute. Resolve it before voiding the claim.`);
            const decided = (l: ClaimLine) => l.acceptedAmount + l.disputedAmount + l.recoveredAmount + l.writtenOffAmount > 0;
            if (w.claimLines.some((l) => l.claimId === claim.id && decided(l))) refuse(`${claim.id} already has decisions on its lines, so it cannot be voided.`);
            claim.status = "void";
            break;
          }
          case "reverse_settlement": {
            const st = must(w.settlements.find((x) => x.id === target.id), `Settlement ${target.id}`);
            refuseOnPostingSet(st, "reversed");
            if (st.status !== "approved" || st.erpPosting !== "queued") refuse(`${st.id} is already posted to the ERP; reverse it there.`);
            st.status = "reversed";
            must(w.creditNotes.find((c) => c.id === st.creditNoteId), `Credit note ${st.creditNoteId}`).status = "void";
            break;
          }
          case "discard_draft": {
            if (target.kind === "promotion") {
              const p = must(w.promotions.find((x) => x.id === target.id), `Promotion ${target.id}`);
              if (planStanding(p) !== "draft") refuse(`${p.name} is no longer a draft.`);
              // Discarded by its stage code (D62): the draft ends Cancelled, never deleted; the legacy pair follows.
              enterStage(p as TradeActivity, "ACT.CANCELLED", s.nowIso());
            } else if (target.kind === "claimPack") {
              const pack = must(w.claimPacks.find((x) => x.id === target.id), `Claim pack ${target.id}`);
              if (pack.status !== "draft") refuse(`${pack.id} is no longer a draft.`);
              pack.status = "withdrawn";
            } else refuse(NO_UNDO);
            break;
          }
          case "release_hold": {
            if (target.kind !== "promotion") refuse(NO_UNDO);
            const p = must(w.promotions.find((x) => x.id === target.id), `Promotion ${target.id}`);
            if (!p.hold) refuse(`${p.name} is no longer held.`);
            p.hold = null;
            break;
          }
          case "reopen_line": {
            // D55: the Settler's clearing goes back to undecided while nothing downstream has used it.
            const r = settlerReopen(w, target);
            if ("refused" in r) refuse(r.refused);
            for (const id of r.lineIds) {
              const line = must(w.claimLines.find((l) => l.id === id), `Claim line ${id}`);
              line.acceptedAmount = 0;
              if (line.match !== undefined) line.match = { ...line.match, decidedBy: null, decidedAt: null };
            }
            const claimId = must(w.claimLines.find((l) => l.id === r.lineIds[0]), `Claim line ${r.lineIds[0]}`).claimId;
            refreshClaimStatus(w, claimId);
            break;
          }
          case "reopen_window":
            return refuse(NO_UNDO);
          default: {
            const unknown: never = kind;
            return refuse(`Unknown undo kind ${String(unknown)}.`);
          }
        }
        run.undoneAt = s.nowIso();
        log(w, s.nowIso(), human(input.byPersonId), "agent.undone", { kind: "agentRun", id: runId }, `Undid: ${run.note}`);
        return copyOf(run);
      })
  };
}

export function activityWrites(s: WriteStore): Pick<ActivityApi, "append"> {
  return {
    append: async (input) =>
      s.write(["activity"], (w) => {
        if (!resolves(w, input.recordRef)) must(undefined, `${input.recordRef.kind} ${input.recordRef.id}`);
        return copyOf(log(w, s.nowIso(), input.actor, input.action, input.recordRef, input.summary, input.note));
      })
  };
}
