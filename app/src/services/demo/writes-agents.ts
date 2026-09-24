// Demo writes for stored AI outputs, reviews, agent runs and policies, and the raw activity log.
import { RECORD_KIND_COLLECTION, type RecordRef, type World } from "@/domain/types";
import type { ActivityApi, AgentsApi, LearningApi } from "../contracts";
import { copyOf, human, log, must, nextNumber, refuse } from "./support";
import type { DemoStore } from "./store";

function resolves(w: World, ref: RecordRef): boolean {
  return (w[RECORD_KIND_COLLECTION[ref.kind]] as Array<{ id: string }>).some((r) => r.id === ref.id);
}

export function learningWrites(s: DemoStore): Pick<LearningApi, "saveAiOutput" | "finaliseScorecard"> {
  return {
    saveAiOutput: async (input, by) =>
      s.write(["aiOutputs"], (w) => {
        if (!resolves(w, input.recordRef)) must(undefined, `${input.recordRef.kind} ${input.recordRef.id}`);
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

export function agentWrites(s: DemoStore): Pick<AgentsApi, "updatePolicy" | "logRun" | "undo"> {
  return {
    updatePolicy: async (id, input) =>
      s.write(["agentPolicies"], (w) => {
        const p = must(w.agentPolicies.find((x) => x.id === id), `Agent policy ${id}`);
        if (input.enabled !== undefined) p.enabled = input.enabled;
        if (input.values !== undefined) p.values = { ...p.values, ...input.values };
        log(w, s.nowIso(), human(input.byPersonId), "agent.policy_updated", { kind: "agentPolicy", id }, `Updated the ${p.agent.replace(/_/g, " ")} policy`);
        return copyOf(p);
      }),
    logRun: async (input) => {
      const existing = s.world().agentRuns.find((r) => r.idempotencyKey === input.idempotencyKey);
      if (existing !== undefined) return copyOf(existing);
      return s.write(["agentRuns"], (w) => {
        const run = { ...input, id: nextNumber(w.agentRuns.map((r) => r.id), "AR-N-"), undoneAt: null };
        w.agentRuns.push(run);
        log(w, s.nowIso(), { kind: "agent", agent: input.agent }, `agent.${input.outcome}`, { kind: "agentRun", id: run.id }, input.note);
        return copyOf(run);
      });
    },
    undo: async (runId, input) =>
      s.write(["agentRuns", "claims", "settlements", "creditNotes", "promotions", "claimPacks"], (w) => {
        const run = must(w.agentRuns.find((r) => r.id === runId), `Agent run ${runId}`);
        if (run.undo === null) refuse("This agent action cannot be undone.");
        if (run.undoneAt !== null) refuse("This agent action has already been undone.");
        const target = run.undo.target;
        if (run.undo.kind === "void_claim") {
          const settled = w.settlements.some((st) => st.claimId === target.id && st.status !== "reversed");
          if (settled) refuse("Reverse the settlements on this claim first.");
          must(w.claims.find((c) => c.id === target.id), `Claim ${target.id}`).status = "void";
        } else if (run.undo.kind === "reverse_settlement") {
          const st = must(w.settlements.find((x) => x.id === target.id), `Settlement ${target.id}`);
          if (st.status !== "approved" || st.erpPosting !== "queued") refuse(`${st.id} is already posted to the ERP; reverse it there.`);
          st.status = "reversed";
          must(w.creditNotes.find((c) => c.id === st.creditNoteId), `Credit note ${st.creditNoteId}`).status = "void";
        } else if (run.undo.kind === "discard_draft" && target.kind === "promotion") {
          const p = must(w.promotions.find((x) => x.id === target.id), `Promotion ${target.id}`);
          if (p.status !== "draft") refuse(`${p.name} is no longer a draft.`);
          p.status = "withdrawn";
        } else if (run.undo.kind === "discard_draft" && target.kind === "claimPack") {
          const pack = must(w.claimPacks.find((x) => x.id === target.id), `Claim pack ${target.id}`);
          if (pack.status !== "draft") refuse(`${pack.id} is no longer a draft.`);
          pack.status = "withdrawn";
        }
        run.undoneAt = s.nowIso();
        log(w, s.nowIso(), human(input.byPersonId), "agent.undone", { kind: "agentRun", id: runId }, `Undid: ${run.note}`);
        return copyOf(run);
      })
  };
}

export function activityWrites(s: DemoStore): Pick<ActivityApi, "append"> {
  return {
    append: async (input) =>
      s.write(["activity"], (w) => {
        if (!resolves(w, input.recordRef)) must(undefined, `${input.recordRef.kind} ${input.recordRef.id}`);
        return copyOf(log(w, s.nowIso(), input.actor, input.action, input.recordRef, input.summary, input.note));
      })
  };
}
