// Agent Run records (the overnight work and earlier runs) and the append-only activity log, derived from the seed records.
import type { ActivityEntry, Actor, AgentRun, RecordRef } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { shiftIso } from "@/lib/time";
import { at } from "./constants";
import { AGENT_SETTLED_CLAIMS, claimLines, claims, matchResults } from "./claims";
import { promotions } from "./promotions";
import { claimPacks, disputes, settlements } from "./settlements";

const MODEL = "gemini-3.8-flash";
const HOUR = 3_600_000;
const ref = (kind: RecordRef["kind"], id: string): RecordRef => ({ kind, id });
const linesOf = (claimId: string) => claimLines.filter((l) => l.claimId === claimId);

function run(r: Omit<AgentRun, "undoneAt" | "idempotencyKey" | "model" | "tokens" | "escalatedTo"> & Partial<Pick<AgentRun, "model" | "tokens" | "escalatedTo">>): AgentRun {
  return { undoneAt: null, idempotencyKey: `${r.agent}:${r.recordsTouched[0]?.id ?? r.id}`, model: null, tokens: null, escalatedTo: null, ...r };
}

const intakeRuns: AgentRun[] = claims.map((c) =>
  run({
    id: `AR-INT-${c.id}`,
    agent: "claim_intake",
    trigger: { kind: "event", event: "document.received" },
    inputs: { document: c.sourceDocumentName, partnerId: c.partnerId },
    actions: [`Read ${linesOf(c.id).length} lines`, `Linked ${c.promotionId ?? "no promotion"}`, "Started matching"],
    recordsTouched: [ref("claim", c.id), ...linesOf(c.id).map((l) => ref("claimLine", l.id))],
    policyApplied: { minExtractionConfidence: 0.85 },
    confidence: c.intakeConfidence,
    outcome: "done",
    undo: { kind: "void_claim", target: ref("claim", c.id) },
    model: MODEL,
    tokens: 1_200 + linesOf(c.id).length * 900,
    at: shiftIso(c.receivedAt, 60_000),
    note: `Read ${c.sourceDocumentName} into ${linesOf(c.id).length} lines`
  })
);

const settlerRuns: AgentRun[] = claims
  .filter((c) => AGENT_SETTLED_CLAIMS.has(c.id))
  .map((c) => {
    const s = settlements.find((x) => x.claimId === c.id && x.approvedBy.kind === "agent");
    if (s === undefined) throw new Error(`no agent settlement for ${c.id}`);
    // D54, D55: the overnight runs (their sets reversed before posting by S3) cleared lines for posting, the line decisions of
    // record, and posted nothing; the earlier runs' rounds posted before the rebase. Neither is "settled" in the copy.
    const overnight = s.erpPosting !== "posted";
    const lines = s.allocations.length;
    return run({
      id: `AR-SET-${c.id}`,
      agent: "straight_through_settler",
      trigger: { kind: "event", event: "line.matched" },
      inputs: { claimId: c.id, lines },
      actions: overnight
        ? [`Cleared ${lines} ${lines === 1 ? "line" : "lines"} for posting (the line decisions of record)`, "Left posting to finance review and Commercial Finance's posting approval"]
        : [`Cleared ${lines} ${lines === 1 ? "line" : "lines"}`, `Posted in a round before the rebase, credit note ${s.creditNoteId}`],
      recordsTouched: overnight ? s.allocations.map((a) => ref("claimLine", a.lineId)) : [...s.allocations.map((a) => ref("claimLine", a.lineId)), ref("settlement", s.id), ref("creditNote", s.creditNoteId)],
      policyApplied: { minConfidence: 0.9, valueLimit: 150_000, evidenceGate: true },
      confidence: 1, // what code computes (D18): the lowest 2C match confidence over the lines cleared; every cleared seed line scores 1.00
      outcome: "done",
      undo: overnight ? { kind: "reopen_line", target: ref("claim", c.id) } : { kind: "reverse_settlement", target: ref("settlement", s.id) },
      at: s.approvedAt,
      note: overnight ? `Cleared ${formatAed(s.amount)} for posting straight through` : `Cleared ${formatAed(s.amount)} straight through (posted before the rebase)`
    });
  });

const exceptionRuns: AgentRun[] = matchResults
  .filter((m) => m.agentDecision === "escalated")
  .map((m) => {
    const duplicate = m.duplicateOfLineId !== null;
    return run({
      id: `AR-EXC-${m.claimLineId}`,
      agent: "exception_worker",
      trigger: { kind: "event", event: "line.failed_match" },
      inputs: { claimLineId: m.claimLineId },
      actions: duplicate ? [`Found duplicate of ${m.duplicateOfLineId}`, "Wrote a reasoned note"] : ["Re-checked with widened tolerance", "Still unresolved", "Wrote a reasoned note"],
      recordsTouched: [ref("claimLine", m.claimLineId)],
      policyApplied: { widenedTolerancePct: 0.03 },
      confidence: duplicate ? 0.99 : 0.62,
      outcome: "escalated",
      escalatedTo: "claims",
      undo: null, // reopening a line has no automatic undo yet (services SUPPORTED_UNDO_KINDS), so the console offers none
      model: MODEL,
      tokens: 900,
      at: shiftIso(m.matchedAt, 4 * HOUR),
      note: duplicate ? "Duplicate line escalated to the Claims Analyst" : "Unresolved line escalated to the Claims Analyst"
    });
  });

const reporterRuns: AgentRun[] = claimPacks.map((p) =>
  run({
    id: `AR-PRP-${p.id}`,
    agent: "principal_reporter",
    trigger: { kind: "event", event: "execution.completed" },
    inputs: { principalId: p.principalId, promotions: p.promotionIds.length },
    actions: ["Built spend by mechanic", "Collected the evidence gallery", "Drafted the pack"],
    recordsTouched: [ref("claimPack", p.id)],
    policyApplied: { minEvidenceCoverage: 0.9 },
    confidence: null,
    outcome: "done",
    escalatedTo: "claims",
    undo: { kind: "discard_draft", target: ref("claimPack", p.id) },
    model: MODEL,
    tokens: 2_400,
    at: p.draftedAt,
    note: `Drafted claim pack ${p.id} for the Claims Analyst to submit`
  })
);

const storyRuns: AgentRun[] = [
  run({
    id: "AR-NCP-PRM-2026-0142", agent: "next_cycle_planner", trigger: { kind: "event", event: "review.opened" }, inputs: { sourcePromotionId: "PRM-2026-0142", envelopeId: "env-hal-fy27h1" },
    actions: ["Ranked mechanics by return", "Fitted the mix inside the envelope and the Ramadan window", "Created draft PRM-2027-0007"],
    recordsTouched: [ref("promotion", "PRM-2027-0007"), ref("recommendation", "NCR-2026-0142"), ref("scorecard", "SC-PRM-2026-0142")], policyApplied: { maxEnvelopeShare: 0.3 }, confidence: 0.81, outcome: "done", escalatedTo: "trade",
    undo: { kind: "discard_draft", target: ref("promotion", "PRM-2027-0007") }, model: MODEL, tokens: 3_100, at: at("2026-09-24", "02:40"), note: "Drafted Ramadan Hydration 2027 for Trade Marketing to review"
  }),
  run({
    id: "AR-BG-PRM-2027-0007", agent: "budget_guardian", trigger: { kind: "event", event: "draft.changed" }, inputs: { envelopeId: "env-hal-fy27h1", draft: "PRM-2027-0007" },
    actions: ["Warned: envelope at 97% with this draft", "Proposed moving AED 40,000 from PRM-2026-0158-L12"],
    recordsTouched: [ref("promotion", "PRM-2027-0007"), ref("envelope", "env-hal-fy27h1"), ref("promotionLine", "PRM-2026-0158-L12")], policyApplied: { warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 }, confidence: null, outcome: "escalated", escalatedTo: "finance",
    undo: null, model: MODEL, tokens: 700, at: at("2026-09-24", "02:42"), note: "Reallocation proposal needs Commercial Finance"
  }),
  run({
    id: "AR-EC-PRM-2026-0149", agent: "evidence_chaser", trigger: { kind: "clock", event: "daily.06:00" }, inputs: { promotionId: "PRM-2026-0149", storesWithoutProof: 1 },
    actions: ["Pinned a nudge for Joel Fernandes: Palmgate Mirdif has no proof", "Kept today's visit on the route"],
    recordsTouched: [ref("promotion", "PRM-2026-0149"), ref("storeVisit", "VS-2026-0149-mirdif")], policyApplied: { chaseDaysBefore: 5, escalateDaysBefore: 2 }, confidence: null, outcome: "done",
    undo: null, at: at("2026-09-24", "06:00"), note: "Nudged the Mirdif visit five days before the window closes"
  }),
  run({
    id: "AR-EC-PRM-2026-0151", agent: "evidence_chaser", trigger: { kind: "clock", event: "daily.06:00" }, inputs: { promotionId: "PRM-2026-0151", storesWithoutProof: 2 },
    actions: ["Pinned nudges for Souqline Al Quoz and Ras Al Khor"],
    recordsTouched: [ref("promotion", "PRM-2026-0151"), ref("storeVisit", "VS-2026-0151-al-quoz"), ref("storeVisit", "VS-2026-0151-ras-al-khor")], policyApplied: { chaseDaysBefore: 5, escalateDaysBefore: 2 }, confidence: null, outcome: "done",
    undo: null, at: at("2026-09-24", "06:01"), note: "Two pallet displays still need proof"
  }),
  run({
    id: "AR-DS-PRM-2026-0153", agent: "deadline_shepherd", trigger: { kind: "clock", event: "daily.06:00" }, inputs: { promotionId: "PRM-2026-0153", unconfirmedStores: 5 },
    actions: ["Reminded Palmgate: 5 stores have not confirmed quantities", "Listed the non-responders"],
    recordsTouched: [ref("promotion", "PRM-2026-0153")], policyApplied: { reminderHours: 1 }, confidence: null, outcome: "done",
    undo: null, at: at("2026-09-24", "06:02"), note: "Readiness window for Autumn Crisps Display closes soon"
  })
];

export const agentRuns: AgentRun[] = [...intakeRuns, ...settlerRuns, ...exceptionRuns, ...reporterRuns, ...storyRuns].sort((a, b) => a.at.localeCompare(b.at));

// ── Activity log ───────────────────────────────────────────────────────────────
const human = (personId: string): Actor => ({ kind: "human", personId });
type Draft = Omit<ActivityEntry, "id">;
const drafts: Draft[] = [];
const log = (at_: string, actor: Actor, action: string, recordRef: RecordRef, summary: string, note: string | null = null) => drafts.push({ at: at_, actor, action, recordRef, summary, note });

for (const p of promotions) {
  const r = ref("promotion", p.id);
  log(p.createdAt, p.origin === "agent" ? { kind: "agent", agent: "next_cycle_planner" } : human(p.ownerId), "promotion.created", r, `Created ${p.name}`);
  if (p.submittedAt !== null) log(p.submittedAt, human(p.ownerId), "promotion.submitted", r, `Submitted for funds approval at ${formatAed(p.requestedSpend ?? p.plannedSpend)}`);
  for (const a of p.approvals) log(a.at, human(a.byId), `promotion.${a.step}_${a.decision}`, r, `${a.step === "funds" ? "Funds" : "Authority"} step: ${a.decision.replace(/_/g, " ")}`, a.note);
}
for (const c of claims) log(c.receivedAt, { kind: "agent", agent: "claim_intake" }, "claim.received", ref("claim", c.id), `Received ${c.id} for ${formatAed(c.documentTotal)}`);
for (const s of settlements) log(s.approvedAt, s.approvedBy, "settlement.approved", ref("settlement", s.id), `Settled ${formatAed(s.amount)} on ${s.claimId}`);
for (const d of disputes) {
  log(d.raisedAt, d.raisedBy, "dispute.raised", ref("dispute", d.id), `Raised a dispute for ${formatAed(d.amount)}`);
  if (d.resolvedAt !== null) log(d.resolvedAt, d.status === "written_off" ? human("ps-arjun") : human("ps-mariam"), `dispute.${d.status}`, ref("dispute", d.id), d.status === "written_off" ? "Written off" : "Resolved");
}
for (const p of claimPacks) {
  log(p.draftedAt, p.draftedBy, "claimPack.drafted", ref("claimPack", p.id), `Drafted claim pack ${p.id}`);
  if (p.submittedAt !== null) log(p.submittedAt, human("ps-mariam"), "claimPack.submitted", ref("claimPack", p.id), `Submitted ${p.id} to the principal`);
  if (p.confirmedAt !== null && p.confirmedById !== null) log(p.confirmedAt, human(p.confirmedById), "claimPack.confirmed", ref("claimPack", p.id), `Confirmed ${p.id}`);
}

export const activity: ActivityEntry[] = drafts
  .sort((a, b) => a.at.localeCompare(b.at))
  .map((d, i) => ({ id: `ACT-${String(i + 1).padStart(4, "0")}`, ...d }));
