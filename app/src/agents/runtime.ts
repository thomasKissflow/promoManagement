// The agent runtime on demo data (2F). runAgent runs one agent's 2C policy across the current world and applies its
// decisions through the services, logging each as an Agent Run through toAgentRun (logRun is idempotent on the key, and
// a decision already on record is not logged again). It reads and writes only through the Services contract, so the
// Kissflow implementation (Phase 6) serves it unchanged.
//
// Only the Rules agents move money: the Straight-Through Settler, and the Exception Worker only by handing a resolved
// line to the Settler in the same run (I-2), so the value limit, the confidence floor and the evidence gate stay in one
// place. The AI agents draft (a claim pack, a promotion) and never submit; their AI text is written live when the record is opened (Phase 7).
import {
  deductionIntakeDecision, isInMarket, proofDueFacts, proofDueNudge, proofOverdueMove, settingValue,
  activityNotices, budgetGuardian, capturedInWindow, reworkRecheck, settlerFinanceVerdict, openRoundLines, projectLineClaims, RECHECKED_ARMS, type LineClaimEdit, type ReworkArm, type ReworkRecheckDecision, claimIntakeDecision, deadlineShepherd, isTradeActivity, shepherdApprovalSla, shepherdStartConfirm, stageAssignees, defaultAgentPolicy, envelopeWithPlan, evidenceChaser, exceptionQueue, exceptionRecheck, isVerified,
  lineAnomalies, matchClaimLine, POLICY_DEFAULTS, reallocationCandidates, settleOrEscalate, thresholdsFromPolicy, undecidedAmount, type SettlerDecision
} from "@/domain/engines";
import { AGENTS, type Actor, type AgentKey, type AgentPolicy, type AgentRun, type ClaimLine, type Id, type Promotion, type TradeActivity, type World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { addDays, shiftIso, toDubaiIso } from "@/lib/time";
import { readCollection } from "@/services/collections";
import { ServiceError, type DeductionIntakeInput, type IngestInput, type Services } from "@/services/contracts";
import { nextCyclePlannerDecision, plannerCandidates, principalReporterDecision, reporterCandidates } from "./decisions";
import { guardianFingerprint, toAgentRun, type AgentDecisionInput, type ChaserStoreResult } from "./toAgentRun";

/** The demo clock, or any source of "now" (tests pin it). Agents act at demo time, fast-forward included. */
export interface AgentClock {
  now(): number;
}

export interface AgentRunReport {
  agent: AgentKey;
  status: "ran" | "off" | "failed";
  /** Records the agent looked at: claim lines, drafts, promotions or reviews. */
  checked: number;
  /** Runs this call logged. A decision already on record (the same key) is not logged again. */
  logged: AgentRun[];
  summary: string;
  error: string | null;
}

/** "Run all": the order a real event chain takes (read, settle, re-check, report, plan, guard, chase, shepherd). */
export const RUN_ORDER: readonly AgentKey[] = ["claim_intake", "straight_through_settler", "exception_worker", "principal_reporter", "next_cycle_planner", "budget_guardian", "evidence_chaser", "deadline_shepherd"];

const STATIC_KEYS = ["sellOut", "erpInvoices", "mechanics", "stores", "people", "retailPartners", "brands", "skus", "categories", "principals"] as const;
const DYNAMIC_KEYS = [
  "promotions", "promotionLines", "evidence", "claims", "claimLines", "policies", "agentPolicies", "agentRuns", "matchResults", "settlements", "claimPacks",
  "storeVisits", "storeReadiness", "supportEnvelopes", "scorecards", "nextCycleRecommendations", "disputes", "activity",
  // The Deadline Shepherd's approval SLA and its notices (rebase T2.4).
  "policySettings", "notificationRules", "stageMap"
] as const;
type RuntimeWorld = Pick<World, (typeof STATIC_KEYS)[number] | (typeof DYNAMIC_KEYS)[number]>;

async function readKeys<K extends (typeof STATIC_KEYS)[number] | (typeof DYNAMIC_KEYS)[number]>(s: Services, keys: readonly K[]): Promise<Pick<World, K>> {
  const parts = await Promise.all(keys.map((k) => readCollection(s, k)));
  return Object.fromEntries(keys.map((k, i) => [k, parts[i]])) as unknown as Pick<World, K>;
}

interface Run {
  s: Services;
  agent: AgentKey;
  asOf: string;
  trigger: AgentRun["trigger"];
  w: RuntimeWorld;
  known: Set<string>;
  logged: AgentRun[];
  checked: number;
  /** Counts for the report sentence, e.g. { settled: 2 }. */
  did: Record<string, number>;
}

const agentActor = (agent: AgentKey): Actor => ({ kind: "agent", agent });
const bump = (r: Run, what: string, by = 1) => void (r.did[what] = (r.did[what] ?? 0) + by);
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

async function refresh(r: Run): Promise<void> {
  r.w = { ...r.w, ...(await readKeys(r.s, DYNAMIC_KEYS)) };
}

function namesOf(w: RuntimeWorld): Record<Id, string> {
  const out: Record<Id, string> = {};
  for (const x of [...w.stores, ...w.people, ...w.retailPartners, ...w.supportEnvelopes, ...w.promotions]) out[x.id] = x.name;
  return out;
}

export function policyFor(w: Pick<World, "agentPolicies">, agent: AgentKey): AgentPolicy {
  const stored = w.agentPolicies.find((p) => p.agent === agent);
  if (stored !== undefined) return stored;
  return agent in POLICY_DEFAULTS ? defaultAgentPolicy(agent as keyof typeof POLICY_DEFAULTS) : { id: `default-${agent}`, agent, enabled: true, values: {} };
}

/** Logs the run for a decision unless the same decision is already on record. Returns the run and whether it is new. */
async function log(r: Run, input: AgentDecisionInput): Promise<{ run: AgentRun; isNew: boolean }> {
  const draft = toAgentRun(input, { at: r.asOf, trigger: r.trigger, names: namesOf(r.w) });
  const isNew = !r.known.has(draft.idempotencyKey);
  const run = await r.s.agents.logRun(draft);
  if (isNew) {
    r.known.add(draft.idempotencyKey);
    r.logged.push(run);
    r.w = { ...r.w, agentRuns: [...r.w.agentRuns, run] };
  }
  return { run, isNew };
}

// ── Money: the Straight-Through Settler and the Exception Worker's hand-off ──────────────────────────────────────

const liveClaim = (w: Pick<World, "claims">, l: ClaimLine) => w.claims.some((c) => c.id === l.claimId && c.status !== "void");
const settledOn = (w: Pick<World, "settlements">, lineId: Id) => w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => a.lineId === lineId).reduce((a, x) => a + x.amount, 0);
const toFils = (x: number) => Math.round(x * 100) / 100;
const SETTLER_ACCEPT_NOTE = "Accepted straight through by the Straight-Through Settler.";

/** A line already with the Claims Analyst: an escalation on record that nobody undid. */
function escalatedAlready(w: Pick<World, "agentRuns">, lineId: Id): boolean {
  return w.agentRuns.some((x) => x.undoneAt === null && x.outcome === "escalated" && (x.agent === "straight_through_settler" || x.agent === "exception_worker") && x.recordsTouched.some((t) => t.kind === "claimLine" && t.id === lineId));
}

/**
 * M5: a Settler run whose accept landed but whose settlement did not (an interrupted run). The accept is on the activity
 * log as the Settler's, and no Settler run names the line yet; a run that was later undone does name it, so an undone
 * settlement is never settled again.
 */
export function interruptedSettlements(w: Pick<World, "activity" | "agentRuns" | "claimLines" | "claims" | "settlements">): ClaimLine[] {
  const accepted = new Set(w.activity.filter((a) => a.action === "claimLine.accept" && a.actor.kind === "agent" && a.actor.agent === "straight_through_settler").map((a) => a.recordRef.id));
  const onRecord = new Set(w.agentRuns.filter((x) => x.agent === "straight_through_settler").flatMap((x) => x.recordsTouched.filter((t) => t.kind === "claimLine").map((t) => t.id)));
  return w.claimLines.filter((l) => accepted.has(l.id) && !onRecord.has(l.id) && liveClaim(w, l) && toFils(l.acceptedAmount - settledOn(w, l.id)) > 0);
}

/**
 * Accept-then-approve, safe to retry (M5): the accept is made only for what is still undecided, so a retry after an
 * interrupted run goes straight to the settlement; the settlement covers only what the Settler accepted. `amount` 0
 * resumes an interrupted run: nothing new is accepted, and what the Settler accepted earlier is settled.
 */
async function settleLine(r: Run, lineId: Id, amount: number): Promise<{ id: Id; creditNoteId: Id; amount: number }> {
  const by = agentActor("straight_through_settler");
  const before = r.w.claimLines.find((l) => l.id === lineId);
  if (before === undefined) throw new Error(`Claim line ${lineId} was not found.`);
  const accept = toFils(Math.min(amount, undecidedAmount(before)));
  if (accept > 0) {
    await r.s.claims.decideLine({ lineId, action: "accept", amount: accept, by, note: SETTLER_ACCEPT_NOTE });
    await refresh(r);
  }
  const line = r.w.claimLines.find((l) => l.id === lineId) ?? before;
  const room = toFils(line.acceptedAmount - settledOn(r.w, lineId));
  const settle = accept > 0 ? Math.min(room, amount) : room;
  if (!(settle > 0)) throw new Error(`${lineId} has nothing accepted left to settle.`);
  const { settlement, creditNote } = await r.s.settlements.approve({ claimId: line.claimId, allocations: [{ lineId, amount: settle }], by });
  await refresh(r);
  bump(r, "settled");
  bump(r, "settledAmount", settle);
  return { id: settlement.id, creditNoteId: creditNote.id, amount: settle };
}

/** The line's stored decision for the claim record: the newest match result names the run (a re-match adds a record). */
async function recordDecision(r: Run, lineId: Id, decision: "straight_through" | "escalated", run: AgentRun, promotionLineIds?: Id[]): Promise<void> {
  const line = r.w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) return;
  const prev = r.w.matchResults.filter((m) => m.claimLineId === lineId).sort((a, b) => b.matchedAt.localeCompare(a.matchedAt))[0];
  const m = matchClaimLine(r.w, lineId);
  await r.s.claims.recordMatch({ claimLineId: lineId, promotionLineIds: promotionLineIds ?? line.promotionLineIds, erpInvoiceIds: prev?.erpInvoiceIds ?? [], evidenceIds: prev?.evidenceIds ?? [], duplicateOfLineId: m.duplicateOfLineId, agentDecision: decision, agentRunId: run.id, explanationId: null }, agentActor(run.agent));
  await refresh(r);
}

async function settlerSweep(r: Run): Promise<void> {
  await settlerLineSweep(r);
  await financeReviewSweep(r);
  await erpWatchSweep(r);
}

async function settlerLineSweep(r: Run): Promise<void> {
  const policy = policyFor(r.w, "straight_through_settler");
  for (const line of interruptedSettlements(r.w)) {
    r.checked += 1;
    const st = await settleLine(r, line.id, 0);
    const match = matchClaimLine(r.w, line.id);
    const decision: SettlerDecision = {
      claimLineId: line.id, action: "settle", amount: st.amount, confidence: match.confidence, outcome: "done", escalatedTo: null,
      policyApplied: { minConfidence: policy.values.minConfidence ?? POLICY_DEFAULTS.straight_through_settler.minConfidence, valueLimit: policy.values.valueLimit ?? POLICY_DEFAULTS.straight_through_settler.valueLimit, evidenceGate: true },
      reasons: [`Finished an interrupted settlement: the ${formatAed(st.amount, { fils: true })} the Settler accepted earlier is now settled.`]
    };
    const { run, isNew } = await log(r, { agent: "straight_through_settler", decision, claimId: line.claimId, settlement: st, handedOffBy: null });
    if (isNew) await recordDecision(r, line.id, "straight_through", run);
  }
  const lineIds = r.w.claimLines.filter((l) => liveClaim(r.w, l) && undecidedAmount(l) > 0).map((l) => l.id);
  r.checked += lineIds.length;
  for (const id of lineIds) {
    const line = r.w.claimLines.find((l) => l.id === id);
    if (line === undefined || !liveClaim(r.w, line) || undecidedAmount(line) <= 0) continue;
    const d = settleOrEscalate({ match: matchClaimLine(r.w, id), anomalies: lineAnomalies(r.w, id), undecidedAmount: undecidedAmount(line), policy });
    if (d.action === "settle") {
      const st = await settleLine(r, id, d.amount);
      const { run, isNew } = await log(r, { agent: "straight_through_settler", decision: d, claimId: line.claimId, settlement: st, handedOffBy: null });
      if (isNew) await recordDecision(r, id, "straight_through", run);
    } else if (d.action === "escalate") {
      if (escalatedAlready(r.w, id)) {
        bump(r, "alreadyEscalated");
        continue;
      }
      const { run, isNew } = await log(r, { agent: "straight_through_settler", decision: d, claimId: line.claimId, settlement: null, handedOffBy: null });
      if (isNew) {
        bump(r, "escalated");
        await recordDecision(r, id, "escalated", run);
      }
    }
  }
}

// ── Phase 3 on the trade activity: finance review, the ERP watch, the rework re-check (rebase T3.4) ──────────────

const openArmsOf = (p: TradeActivity) => {
  const arms = p.tradeActivity.finance.openArms ?? [];
  return arms.length > 0 ? arms : [p.tradeActivity.stageCode];
};

/**
 * D29, D55: at finance review the Settler completes Send to posting only within its limits (every claimed line
 * cleared, confidence and value limit, nothing held, disputed or anomalous, the policy switch on). It clears for
 * posting; the services park the round, and posting approval stays with Commercial Finance. An activity it may not
 * complete stays with the Claims Analyst, and nothing is logged for it.
 */
async function financeReviewSweep(r: Run, only?: Id): Promise<void> {
  const policy = policyFor(r.w, "straight_through_settler");
  const limits = { minConfidence: policy.values.minConfidence ?? POLICY_DEFAULTS.straight_through_settler.minConfidence, valueLimit: policy.values.valueLimit ?? POLICY_DEFAULTS.straight_through_settler.valueLimit };
  const at = r.w.promotions.filter(isTradeActivity).filter((p) => p.tradeActivity.stageCode === "ACT.FIN" && (only === undefined || p.id === only));
  // Activities are not lines: the report's "checked" count stays the lines it looked at; what it did says the rest.
  for (const p of at) {
    const verdict = settlerFinanceVerdict(r.w, p, r.w.policySettings, limits);
    if (!verdict.mayComplete) continue;
    const amount = openRoundLines(r.w, p).gross;
    if (!(amount > 0)) continue;
    // The step is a role queue: the Settler acts in the presenter's session (M1); Kissflow records the session user, the run records the agent.
    const holder = stageAssignees(p, r.w).personIds[0] ?? null;
    const moved = await r.s.tradeActivities.financeDecide(p.id, { by: agentActor("straight_through_settler"), decision: ["send_to_posting"] });
    await refresh(r);
    bump(r, "cleared");
    bump(r, "clearedAmount", amount);
    await log(r, { agent: "straight_through_settler", move: "finance_review", activityId: p.id, verdict, amount, stage: stageName(r, moved.tradeActivity.stageCode), policyApplied: { ...limits }, asPerson: holder === null ? "the presenter" : (r.w.people.find((x) => x.id === holder)?.name ?? holder) });
  }
}

/** The Settler's ERP watch (design §4, A17): an activity at ERP posting whose set is posted completes when the simulated references return. */
async function erpWatchSweep(r: Run, only?: Id): Promise<void> {
  const at = r.w.promotions.filter(isTradeActivity).filter((p) => p.tradeActivity.stageCode === "ACT.ERP" && (only === undefined || p.id === only));
  for (const p of at) {
    const set = r.w.settlements.find((s) => s.id === p.tradeActivity.finance.postingSetId);
    if (set?.postingSet?.parkStatus !== "posted") continue;
    const moved = await r.s.tradeActivities.completeErp(p.id, { by: agentActor("straight_through_settler") });
    await refresh(r);
    bump(r, "erpCompleted");
    await log(r, { agent: "straight_through_settler", move: "erp_watch", activityId: p.id, erpNumbers: set.postingSet.erpDocNumbers ?? "", stage: stageName(r, moved.tradeActivity.stageCode) });
  }
}

/** The Exception Queue Worker re-checks every open proof or master data arm (one run per arm and outcome). */
async function reworkRecheckSweep(r: Run, only?: Id): Promise<ReworkRecheckDecision[]> {
  const policy = policyFor(r.w, "exception_worker");
  const out: ReworkRecheckDecision[] = [];
  for (const p of r.w.promotions.filter(isTradeActivity).filter((x) => only === undefined || x.id === only)) {
    for (const arm of openArmsOf(p).filter((a): a is ReworkArm => (RECHECKED_ARMS as readonly string[]).includes(a))) {
      const d = reworkRecheck(r.w, p, arm, policy);
      out.push(d);
      if (d.outcome === "skipped") continue;
      const { isNew } = await log(r, { agent: "exception_worker", move: "rework_recheck", decision: d });
      if (isNew) bump(r, d.ready ? "recheckedReady" : "recheckedHeld");
    }
  }
  return out;
}

async function exceptionSweep(r: Run): Promise<void> {
  await reworkRecheckSweep(r);
  const policy = policyFor(r.w, "exception_worker");
  const settlerPolicy = policyFor(r.w, "straight_through_settler");
  const queue = exceptionQueue(r.w, { settlerPolicy }).map((i) => i.claimLineId);
  r.checked += queue.length;
  for (const id of queue) {
    const line = r.w.claimLines.find((l) => l.id === id);
    if (line === undefined || undecidedAmount(line) <= 0) continue;
    const d = exceptionRecheck(r.w, id, policy);
    if (d.outcome === "escalated") {
      if (escalatedAlready(r.w, id)) {
        bump(r, "alreadyEscalated");
        continue;
      }
      const { run, isNew } = await log(r, { agent: "exception_worker", decision: d, handoff: null });
      if (isNew) {
        bump(r, "escalated");
        await recordDecision(r, id, "escalated", run);
      }
      continue;
    }
    if (d.outcome !== "done") continue;
    // I-2: "done" means resolved for re-settlement; the Settler decides in the same run, with its own limits.
    const s = settleOrEscalate({ match: d.match, anomalies: d.anomalies, undecidedAmount: undecidedAmount(line), policy: settlerPolicy });
    if (s.action === "settle") {
      const st = await settleLine(r, id, s.amount);
      await log(r, { agent: "exception_worker", decision: d, handoff: { outcome: "settled", amount: st.amount } });
      const { run, isNew } = await log(r, { agent: "straight_through_settler", decision: s, claimId: line.claimId, settlement: st, handedOffBy: "exception_worker" });
      if (isNew) await recordDecision(r, id, "straight_through", run, d.promotionLineIds.length > 0 ? d.promotionLineIds : undefined);
    } else if (s.action === "escalate") {
      await log(r, { agent: "exception_worker", decision: d, handoff: { outcome: "escalated" } });
      if (!escalatedAlready(r.w, id)) {
        const { run, isNew } = await log(r, { agent: "straight_through_settler", decision: s, claimId: line.claimId, settlement: null, handedOffBy: "exception_worker" });
        if (isNew) {
          bump(r, "escalated");
          await recordDecision(r, id, "escalated", run);
        }
      }
    } else {
      await log(r, { agent: "exception_worker", decision: d, handoff: { outcome: "settler_off" } });
    }
  }
}

// ── Drafting agents: the Principal Reporter and the Next-Cycle Planner ─────────────────────────────────────────────

async function reporterSweep(r: Run): Promise<void> {
  const policy = policyFor(r.w, "principal_reporter");
  const candidates = reporterCandidates(r.w, r.asOf);
  r.checked += candidates.length;
  for (const p of candidates) {
    const d = principalReporterDecision(r.w, p.id, policy);
    if (d.action !== "draft") continue;
    const pack = await r.s.claimPacks.draft({ principalId: p.principalId, promotionIds: [p.id], cadence: d.cadence, periodStart: p.start, periodEnd: p.end, narrativeId: null }, agentActor("principal_reporter"));
    await refresh(r);
    bump(r, "drafted");
    await log(r, { agent: "principal_reporter", decision: d, promotionName: p.name, principalId: p.principalId, claimPackId: pack.id });
  }
}

async function plannerSweep(r: Run): Promise<void> {
  const policy = policyFor(r.w, "next_cycle_planner");
  // A review the Planner already drafted from (and nobody discarded) is done.
  const drafted = new Set(r.w.agentRuns.filter((x) => x.agent === "next_cycle_planner" && x.outcome === "done" && x.undoneAt === null).flatMap((x) => x.recordsTouched.filter((t) => t.kind === "scorecard").map((t) => t.id)));
  const candidates = plannerCandidates(r.w).filter((sc) => !drafted.has(sc.id));
  r.checked += candidates.length;
  for (const sc of candidates) {
    const d = nextCyclePlannerDecision(r.w, sc.id, policy);
    const source = r.w.promotions.find((p) => p.id === d.sourcePromotionId);
    if (d.action === "draft" && d.envelopeId !== null && source !== undefined) {
      const draft = await r.s.promotions.createDraft(
        {
          name: `${source.name} · next cycle`, brandId: source.brandId, partnerId: source.partnerId, envelopeId: d.envelopeId, ownerId: source.ownerId, start: d.start, end: d.end, seasonalWindowId: null,
          objective: `Next cycle of ${source.name}, drafted by the Next-Cycle Planner from its review`, successMetric: `More incremental cases per AED 1,000 than ${source.name}`, storeIds: source.storeIds, lines: d.lines, origin: "agent"
        },
        agentActor("next_cycle_planner")
      );
      await refresh(r);
      bump(r, "drafted");
      await log(r, { agent: "next_cycle_planner", decision: d, draftId: draft.id });
    } else if (d.action === "escalate") {
      const { isNew } = await log(r, { agent: "next_cycle_planner", decision: d, draftId: null });
      if (isNew) bump(r, "escalated");
    }
  }
}

// ── The Budget Guardian: warn, hold, propose ───────────────────────────────────────────────────────────────────

/** The action, line and amount a stored Guardian run decided (the seed's runs carry them in their actions and records). */
function storedGuardianFingerprint(run: AgentRun): string {
  if (typeof run.inputs.fingerprint === "string") return run.inputs.fingerprint;
  const action = run.actions[0]?.startsWith("Held") === true ? "hold" : "warn";
  const lineId = run.recordsTouched.find((t) => t.kind === "promotionLine")?.id ?? null;
  const amount = run.actions.map((a) => /AED ([\d,]+(?:\.\d+)?)/.exec(a)).find((m) => m !== null);
  return guardianFingerprint(action, lineId, amount === undefined || amount === null ? null : Number(amount[1].replace(/,/g, "")));
}

async function guardianSweep(r: Run): Promise<void> {
  const stored = policyFor(r.w, "budget_guardian");
  // M3: the envelope thresholds have one source, the Policy record; the Guardian's warn and hold shares are read from it.
  const thresholds = r.w.policies[0] === undefined ? undefined : thresholdsFromPolicy(r.w.policies[0]);
  const policy: AgentPolicy = thresholds === undefined ? stored : { ...stored, values: { ...stored.values, warnPct: thresholds.warnPct, holdPct: thresholds.holdPct } };
  const drafts = r.w.promotions.filter((p) => p.status === "draft" || p.status === "sent_back");
  r.checked += drafts.length;
  for (const p of drafts) {
    const position = envelopeWithPlan(p, r.w.supportEnvelopes, r.w, thresholds);
    const d = budgetGuardian({ position, candidates: reallocationCandidates(r.w, p.id, r.asOf), policy });
    const held = p.hold !== undefined && p.hold !== null;
    const latest = r.w.agentRuns.filter((x) => x.agent === "budget_guardian" && x.recordsTouched.some((t) => t.kind === "promotion" && t.id === p.id)).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))[0];
    const fp = guardianFingerprint(d.action, d.proposal?.lineId ?? null, d.proposal?.amount ?? null);
    if (d.action === "hold" && !held) {
      // A hold a person released stays released until the plan changes (the same decision is not made again).
      if (latest !== undefined && storedGuardianFingerprint(latest) === fp) continue;
      await r.s.promotions.setHold(p.id, { hold: true, reason: d.reasons[0], by: agentActor("budget_guardian") });
      await refresh(r);
      bump(r, "held");
      await log(r, { agent: "budget_guardian", decision: d, promotionId: p.id, hold: "held" });
    } else if (d.action !== "hold" && held) {
      await r.s.promotions.setHold(p.id, { hold: false, reason: "The plan is back under the envelope's hold share.", by: agentActor("budget_guardian") });
      await refresh(r);
      bump(r, "released");
      await log(r, { agent: "budget_guardian", decision: d, promotionId: p.id, hold: "released" });
    } else if (d.action === "warn") {
      if (latest !== undefined && storedGuardianFingerprint(latest) === fp) continue;
      const { isNew } = await log(r, { agent: "budget_guardian", decision: d, promotionId: p.id, hold: null });
      if (isNew) bump(r, "warned");
    }
  }
}

// ── Clock agents: the Evidence Chaser and the Deadline Shepherd ───────────────────────────────────────────────────

/** The field merchandiser who last visited the store (the one Today shows it to), else the first one on the team. */
function merchandiserFor(w: Pick<World, "storeVisits" | "people">, storeId: Id): Id | null {
  const last = w.storeVisits.filter((v) => v.storeId === storeId).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))[0];
  return last?.merchandiserId ?? w.people.find((x) => x.role === "field")?.id ?? null;
}

/** A re-planned visit: 10:00 the next morning while the window is open, else later today. Null when the window has closed. */
export function replanSlot(asOf: string, p: Pick<Promotion, "end">): string | null {
  const tomorrow = shiftIso(addDays(`${asOf.slice(0, 10)}T00:00:00+04:00`, 1), 10 * 3_600_000);
  if (tomorrow < addDays(p.end, 1)) return tomorrow;
  const soon = toDubaiIso(Math.ceil((Date.parse(asOf) + 3_600_000) / 3_600_000) * 3_600_000);
  return soon < addDays(p.end, 1) ? soon : null;
}

async function chaserSweep(r: Run): Promise<void> {
  const policy = policyFor(r.w, "evidence_chaser");
  const today = r.asOf.slice(0, 10);
  // In market on the spine: execution, or execution with the proof overdue (stage codes, D62).
  const promotions = r.w.promotions.filter(isInMarket);
  for (const p of promotions) {
    // M9: only a usable photo is proof (verified, inside the window).
    const evidence = r.w.evidence.filter((e) => e.promotionId === p.id && isVerified(e) && capturedInWindow(e.capturedAt, p));
    const d = evidenceChaser(p, { promotionLines: r.w.promotionLines, evidence, storeVisits: r.w.storeVisits, mechanics: r.w.mechanics, stores: r.w.stores }, r.asOf, policy);
    if (d.outcome === "skipped") continue;
    r.checked += 1;
    const applied: ChaserStoreResult[] = [];
    const closes = addDays(p.end, 1);
    const plan = async (storeId: Id, reason: string): Promise<void> => {
      const later = r.w.storeVisits.find((v) => v.promotionId === p.id && v.storeId === storeId && v.status === "scheduled");
      const slot = replanSlot(r.asOf, p);
      const who = merchandiserFor(r.w, storeId);
      if (later !== undefined || slot === null || who === null) {
        const why = later !== undefined ? "A later visit is already planned; Trade Marketing moves it." : slot === null ? "The window has closed." : "No field merchandiser is on the team.";
        applied.push({ storeId, action: "replan", visitId: later?.id ?? null, merchandiserId: who, result: "not_planned", reason: why });
        return;
      }
      const v = await r.s.execution.scheduleVisit({ promotionId: p.id, storeId, merchandiserId: who, scheduledFor: slot, note: "Re-planned by the Evidence Chaser" }, agentActor("evidence_chaser"));
      r.w = { ...r.w, storeVisits: [...r.w.storeVisits, v] };
      bump(r, "planned");
      applied.push({ storeId, action: "replan", visitId: v.id, merchandiserId: who, result: "planned", reason });
    };
    // One action a day per store: a store the Chaser already nudged or planned today is left alone.
    const visitStore = new Map(r.w.storeVisits.map((v) => [v.id, v.storeId]));
    const actedToday = new Set(
      r.w.agentRuns
        .filter((x) => x.agent === "evidence_chaser" && x.undoneAt === null && x.at.slice(0, 10) === today && x.recordsTouched.some((t) => t.kind === "promotion" && t.id === p.id))
        .flatMap((x) => x.recordsTouched.filter((t) => t.kind === "storeVisit").map((t) => visitStore.get(t.id) ?? ""))
    );
    for (const st of d.stores) {
      if (actedToday.has(st.storeId)) continue;
      // A visit already waiting inside the window (a re-planned one; the decision names the first visit on record).
      const waiting = r.w.storeVisits.find((v) => v.promotionId === p.id && v.storeId === st.storeId && v.status === "scheduled" && v.scheduledFor < closes);
      if (st.action === "escalate") {
        applied.push({ storeId: st.storeId, action: st.action, visitId: st.visitId, merchandiserId: null, result: "escalated", reason: st.reason });
      } else if (st.action === "nudge") {
        if (waiting === undefined) {
          // The visit is done but left no usable photo: a nudge has nowhere to go, so a revisit is planned.
          await plan(st.storeId, "The visit is done but its photo is not proof yet.");
          continue;
        }
        await r.s.execution.nudgeVisit(waiting.id, { agent: "evidence_chaser", text: st.reason });
        bump(r, "nudged");
        applied.push({ storeId: st.storeId, action: st.action, visitId: waiting.id, merchandiserId: waiting.merchandiserId, result: "nudged", reason: st.reason });
      } else if (st.action === "replan" && waiting === undefined) {
        await plan(st.storeId, st.reason);
      }
    }
    if (applied.length === 0) continue;
    await refresh(r);
    const { isNew } = await log(r, { agent: "evidence_chaser", decision: d, applied });
    if (isNew && applied.some((a) => a.result === "escalated")) bump(r, "escalated");
  }
  await proofDueSweep(r, policy);
}

/** Activities a deduction claims for (linked, requested or proposed): their claim arrives by deduction, not by proof (decision 28). */
function claimedByDeduction(w: Pick<World, "claims">): Set<Id> {
  return new Set(w.claims.filter((c) => c.status !== "void" && c.deduction !== undefined).flatMap((c) => [...(c.deduction?.linkedActivityIds ?? []), c.deduction?.pendingLink?.activityId ?? "", c.deduction?.proposedActivityId ?? ""]).filter((x) => x !== ""));
}

/**
 * The Chaser on Proof_Due_Date (zero lead time, checklist T3.4-08): an activity still at execution with lines that have no
 * proof once its due date has come gets one nudge to its initiator (the proof_due notice rule). Nothing before the date.
 */
async function proofDueSweep(r: Run, policy: AgentPolicy): Promise<void> {
  const grace = settingValue(r.w.policySettings, "proof.graceDays");
  const byDeduction = claimedByDeduction(r.w);
  for (const p of r.w.promotions.filter(isInMarket)) {
    const d = proofDueNudge(p, proofDueFacts(p, r.w.promotionLines, grace, byDeduction.has(p.id)), r.asOf, policy);
    if (d.action !== "nudge" || r.known.has(`evidence_chaser:${p.id}:proof_due:${d.due.slice(0, 10)}`)) continue;
    r.checked += 1;
    const entries = activityNotices(r.w, "proof_due", { ...p, tradeActivity: { ...p.tradeActivity, proofDueAt: d.due } }, { at: r.asOf, actorName: AGENTS.evidence_chaser.name, days: 0 });
    if (entries.length > 0) await r.s.config.logNotifications(entries, agentActor("evidence_chaser"));
    await refresh(r);
    const { isNew } = await log(r, { agent: "evidence_chaser", move: "proof_due", decision: d, notified: entries.length });
    if (isNew) bump(r, "proofNudged");
  }
}

async function shepherdSweep(r: Run): Promise<void> {
  const policy = policyFor(r.w, "deadline_shepherd");
  const ids = [...new Set(r.w.storeReadiness.map((x) => x.promotionId))];
  for (const id of ids) {
    const d = deadlineShepherd(id, r.w, r.asOf, policy);
    if (d.outcome === "skipped" || d.action === "none") continue;
    r.checked += 1;
    const p = r.w.promotions.find((x) => x.id === id);
    const readinessIds = r.w.storeReadiness.filter((x) => x.promotionId === id && x.confirmedQty === null).map((x) => x.id);
    const { isNew } = await log(r, { agent: "deadline_shepherd", decision: d, partnerId: p?.partnerId ?? "", readinessIds });
    if (isNew) bump(r, d.action === "lock" ? "locked" : d.action === "remind" ? "reminded" : "listed");
  }
  await approvalSlaSweep(r, policy);
  await startConfirmSweep(r, policy);
  await proofOverdueSweep(r, policy);
}

/** The move EXEC → EXEC_LATE once Proof_Due_Date has passed with proof missing (design §2.4; the Chaser nudged on the date). */
async function proofOverdueSweep(r: Run, policy: AgentPolicy): Promise<void> {
  const grace = settingValue(r.w.policySettings, "proof.graceDays");
  const byDeduction = claimedByDeduction(r.w);
  for (const p of r.w.promotions.filter(isInMarket)) {
    const d = proofOverdueMove(p, proofDueFacts(p, r.w.promotionLines, grace, byDeduction.has(p.id)), r.asOf, policy);
    if (d.action !== "move") continue;
    r.checked += 1;
    try {
      const moved = await r.s.tradeActivities.markProofOverdue(p.id, { by: agentActor("deadline_shepherd") });
      await refresh(r);
      const { isNew } = await log(r, { agent: "deadline_shepherd", move: "proof_overdue", decision: d, stage: stageName(r, moved.tradeActivity.stageCode) });
      if (isNew) bump(r, "proofOverdue");
    } catch (e) {
      if (!(e instanceof ServiceError)) throw e;
      await log(r, { agent: "deadline_shepherd", move: "proof_overdue", decision: d, stage: stageName(r, p.tradeActivity.stageCode), refused: e.message });
    }
  }
}

const stageName = (r: Run, code: string) => r.w.stageMap.find((x) => x.stageCode === code)?.label ?? code;

/**
 * The approval SLA (design v2 §2.4, P4): a level past its deadline is submitted into its overdue twin in this session
 * (the presenter holds every step in the demo, F2). Where the session cannot move it, the escalation is notified
 * instead (soft escalation) and the item stays where it is. One run per level and outcome.
 */
async function approvalSlaSweep(r: Run, policy: AgentPolicy): Promise<void> {
  for (const p of r.w.promotions.filter(isTradeActivity)) {
    const d = shepherdApprovalSla(p, r.w.policySettings, r.asOf, policy);
    if (d.action !== "escalate") continue;
    r.checked += 1;
    let mode: "moved" | "soft" = "moved";
    let stage = "";
    let notified = 0;
    try {
      const moved = await r.s.tradeActivities.escalate(p.id, { by: agentActor("deadline_shepherd") });
      stage = stageName(r, moved.tradeActivity.stageCode);
      notified = activityNotices(r.w, "escalated", moved, { at: r.asOf, level: d.level }).length;
    } catch (e) {
      // Only the session's refusal to move the item (not the step holder, or a Kissflow refusal) turns soft; anything else is a fault.
      if (!(e instanceof ServiceError) || e.code !== "invalid_state") throw e;
      mode = "soft";
      stage = stageName(r, p.tradeActivity.stageCode);
      // Once per item and level: a later sweep finds the soft run on record and sends nothing again.
      if (r.known.has(`deadline_shepherd:${p.id}:sla:L${d.level ?? 0}:soft`)) continue;
      const entries = activityNotices(r.w, "escalated", p, { at: r.asOf, actorName: AGENTS.deadline_shepherd.name, level: d.level, amountText: formatAed(p.plannedSpend) });
      if (entries.length > 0) await r.s.config.logNotifications(entries, agentActor("deadline_shepherd"));
      notified = entries.length;
    }
    await refresh(r);
    const { isNew } = await log(r, { agent: "deadline_shepherd", move: "approval_sla", decision: d, mode, notified, stage });
    if (isNew) bump(r, mode === "moved" ? "slaMoved" : "slaSoft");
  }
}

/** The start-date confirmation (design v2 §2.4): at Approved on the start date, confirmed in progress for the step's holder. */
async function startConfirmSweep(r: Run, policy: AgentPolicy): Promise<void> {
  for (const p of r.w.promotions.filter(isTradeActivity)) {
    const d = shepherdStartConfirm(p, r.asOf, policy);
    if (d.action !== "confirm") continue;
    r.checked += 1;
    const holder = stageAssignees(p, r.w).personIds[0] ?? p.ownerId;
    const asPerson = r.w.people.find((x) => x.id === holder)?.name ?? holder;
    try {
      // Activity_Status is left to the confirm: a customer hold placed at Approved is kept, and the graph goes to On hold.
      const moved = await r.s.tradeActivities.confirm(p.id, { byPersonId: holder, agent: "deadline_shepherd" });
      await refresh(r);
      const { isNew } = await log(r, { agent: "deadline_shepherd", move: "start_confirm", decision: d, stage: stageName(r, moved.tradeActivity.stageCode), asPerson });
      if (isNew) bump(r, "confirmed");
    } catch (e) {
      // One refused confirm (a live session that does not hold the step, a routing record that does not hold) must not stop the run.
      if (!(e instanceof ServiceError)) throw e;
      await log(r, { agent: "deadline_shepherd", move: "start_confirm", decision: d, stage: stageName(r, p.tradeActivity.stageCode), asPerson, refused: e.message });
    }
  }
}

// ── Entry points ─────────────────────────────────────────────────────────────────────────────────────────────

const SWEEPS: Record<AgentKey, (r: Run) => Promise<void>> = {
  // Claim Intake runs when a document arrives (intakeDocument); a sweep has nothing waiting on demo data.
  claim_intake: async () => undefined,
  straight_through_settler: settlerSweep,
  exception_worker: exceptionSweep,
  principal_reporter: reporterSweep,
  next_cycle_planner: plannerSweep,
  budget_guardian: guardianSweep,
  evidence_chaser: chaserSweep,
  deadline_shepherd: shepherdSweep
};

const CHECKED_NOUN: Record<AgentKey, [string, string]> = {
  claim_intake: ["document", "documents"],
  straight_through_settler: ["undecided line", "undecided lines"],
  exception_worker: ["line in the exception queue", "lines in the exception queue"],
  principal_reporter: ["ended activity with a posted round", "ended activities with a posted round"],
  next_cycle_planner: ["closed review", "closed reviews"],
  budget_guardian: ["plan in progress", "plans in progress"],
  evidence_chaser: ["activity in market", "activities in market"],
  deadline_shepherd: ["deadline", "deadlines"]
};

function summarise(r: Run): string {
  if (r.agent === "claim_intake") return "No document is waiting in the simulated inboxes. Claim Intake runs when a document arrives.";
  const [one, many] = CHECKED_NOUN[r.agent];
  const did: string[] = [];
  const n = r.did;
  if (n.settled) did.push(`settled ${plural(n.settled, "line", "lines")} (${formatAed(n.settledAmount ?? 0, { fils: true })})`);
  if (n.cleared) did.push(`completed finance review of ${plural(n.cleared, "activity", "activities")}, ${formatAed(n.clearedAmount ?? 0, { fils: true })} cleared for posting`);
  if (n.erpCompleted) did.push(`completed ERP posting on ${plural(n.erpCompleted, "activity", "activities")} (Simulated ERP)`);
  if (n.recheckedReady) did.push(`cleared ${plural(n.recheckedReady, "rework arm", "rework arms")} to return`);
  if (n.recheckedHeld) did.push(`kept ${plural(n.recheckedHeld, "rework arm", "rework arms")} with the initiator`);
  if (n.drafted) did.push(`drafted ${plural(n.drafted, r.agent === "principal_reporter" ? "claim pack" : "promotion", r.agent === "principal_reporter" ? "claim packs" : "promotions")}`);
  if (n.held) did.push(`held ${plural(n.held, "draft", "drafts")}`);
  if (n.released) did.push(`released ${plural(n.released, "hold", "holds")}`);
  if (n.warned) did.push(`warned on ${plural(n.warned, "draft", "drafts")}`);
  if (n.nudged) did.push(`pinned ${plural(n.nudged, "nudge", "nudges")}`);
  if (n.planned) did.push(`planned ${plural(n.planned, "visit", "visits")}`);
  if (n.reminded) did.push(`sent ${plural(n.reminded, "reminder", "reminders")}`);
  if (n.listed) did.push(`listed non-responders on ${plural(n.listed, "window", "windows")}`);
  if (n.locked) did.push(`locked ${plural(n.locked, "window", "windows")}`);
  if (n.slaMoved) did.push(`moved ${plural(n.slaMoved, "overdue approval", "overdue approvals")} into the overdue step`);
  if (n.slaSoft) did.push(`notified the escalation on ${plural(n.slaSoft, "overdue approval", "overdue approvals")}`);
  if (n.confirmed) did.push(`confirmed ${plural(n.confirmed, "activity", "activities")} at the start date`);
  if (n.proofNudged) did.push(`nudged the initiator on ${plural(n.proofNudged, "proof due date", "proof due dates")}`);
  if (n.proofOverdue) did.push(`moved ${plural(n.proofOverdue, "activity", "activities")} to Proof overdue`);
  if (n.escalated) did.push(`escalated ${n.escalated}`);
  const checked = `Checked ${plural(r.checked, one, many)}`;
  const already = n.alreadyEscalated ? `; ${plural(n.alreadyEscalated, "is", "are")} already with the Claims Analyst` : "";
  if (did.length === 0) return `${checked}${already}. Nothing new to log.`;
  return `${checked}: ${did.join(", ")}${already}. ${plural(r.logged.length, "run", "runs")} logged.`;
}

async function start(s: Services, agent: AgentKey, clock: AgentClock, trigger: AgentRun["trigger"]): Promise<Run> {
  const w = { ...(await readKeys(s, STATIC_KEYS)), ...(await readKeys(s, DYNAMIC_KEYS)) };
  return { s, agent, asOf: toDubaiIso(clock.now()), trigger, w, known: new Set(w.agentRuns.map((x) => x.idempotencyKey)), logged: [], checked: 0, did: {} };
}

function report(r: Run, status: AgentRunReport["status"], error: string | null = null): AgentRunReport {
  return { agent: r.agent, status, checked: r.checked, logged: r.logged, summary: status === "failed" ? `Stopped: ${error ?? "the run failed"}` : summarise(r), error };
}

/**
 * Runs one agent across the current world and applies its decisions through the services. An agent switched off in
 * the Agent console runs nothing and logs nothing (the kill switch). A write the services refuse stops the run; what
 * was already applied and logged stays, and running again picks up where it stopped (M5).
 */
export async function runAgent(agent: AgentKey, services: Services, clock: AgentClock, trigger: AgentRun["trigger"] = { kind: "manual", event: "console.run_now" }): Promise<AgentRunReport> {
  const r = await start(services, agent, clock, trigger);
  if (!policyFor(r.w, agent).enabled) return { agent, status: "off", checked: 0, logged: [], summary: `${AGENTS[agent].name} is switched off in the Agent console, so nothing ran.`, error: null };
  try {
    await SWEEPS[agent](r);
    return report(r, "ran");
  } catch (e) {
    return report(r, "failed", e instanceof Error ? e.message : String(e));
  }
}

/**
 * The Settler on one activity, from the finance review desk or the ERP monitor: finance review (Send to posting within
 * its limits) and the ERP watch, nothing else. Switched off, nothing runs. Never acts at posting approval (D29).
 */
export async function runSettlerOn(activityId: Id, services: Services, clock: AgentClock): Promise<AgentRunReport> {
  const r = await start(services, "straight_through_settler", clock, { kind: "manual", event: "desk.ask_settler" });
  if (!policyFor(r.w, "straight_through_settler").enabled) return { agent: "straight_through_settler", status: "off", checked: 0, logged: [], summary: `${AGENTS.straight_through_settler.name} is switched off in the Agent console, so nothing ran.`, error: null };
  try {
    await financeReviewSweep(r, activityId);
    await erpWatchSweep(r, activityId);
    return report(r, "ran");
  } catch (e) {
    return report(r, "failed", e instanceof Error ? e.message : String(e));
  }
}

/**
 * The Exception Queue Worker's re-check of one activity's open proof or master data arm, logged as its run. The screen
 * returns the arm only when the re-check passes (design §9.4: "re-checks before returning items").
 */
export async function recheckRework(activityId: Id, services: Services, clock: AgentClock, edits: readonly LineClaimEdit[] = []): Promise<{ report: AgentRunReport; decisions: ReworkRecheckDecision[] }> {
  const r = await start(services, "exception_worker", clock, { kind: "event", event: "rework.return_requested" });
  // Line claims the initiator is about to re-attach with the return are re-checked as they will stand.
  if (edits.length > 0) r.w = { ...r.w, promotionLines: projectLineClaims(r.w.promotionLines, edits) };
  try {
    const decisions = await reworkRecheckSweep(r, activityId);
    return { report: report(r, "ran"), decisions };
  } catch (e) {
    return { report: report(r, "failed", e instanceof Error ? e.message : String(e)), decisions: [] };
  }
}

/** The presenter's "run all": every agent in RUN_ORDER, one after the other (writes are sequential). */
export async function runDueAgents(services: Services, clock: AgentClock, trigger: AgentRun["trigger"] = { kind: "manual", event: "presenter.run_all" }): Promise<AgentRunReport[]> {
  const out: AgentRunReport[] = [];
  for (const agent of RUN_ORDER) out.push(await runAgent(agent, services, clock, trigger));
  return out;
}

/**
 * Claim Intake's event path: a document has arrived and been read (the reader is AI: Gemini, live from Phase 7). The rule decides:
 * create (the claim with its promotion, then matching runs on its lines), or escalate (the claim is created without
 * matching and goes to the Claims Analyst, M19). Switched off, the document waits and nothing is created.
 */
export async function intakeDocument(input: IngestInput, services: Services, clock: AgentClock): Promise<AgentRunReport[]> {
  const r = await start(services, "claim_intake", clock, { kind: "event", event: "document.received" });
  const policy = policyFor(r.w, "claim_intake");
  if (!policy.enabled) return [{ agent: "claim_intake", status: "off", checked: 1, logged: [], summary: `${AGENTS.claim_intake.name} is switched off: ${input.sourceDocumentName} waits for the Claims Analyst.`, error: null }];
  r.checked = 1;
  try {
    const d = claimIntakeDecision({ intakeConfidence: input.intakeConfidence, promotionId: input.promotionId, documentTotal: input.documentTotal, lineAmounts: input.lines.map((l) => l.claimedAmount), policy });
    const claim = await services.claims.ingestDocument(input, agentActor("claim_intake"));
    await refresh(r);
    const lineIds = r.w.claimLines.filter((l) => l.claimId === claim.id).map((l) => l.id);
    await log(r, { agent: "claim_intake", decision: d, document: input.sourceDocumentName, partnerId: input.partnerId, claimId: claim.id, lineIds });
    const intake: AgentRunReport = { agent: "claim_intake", status: "ran", checked: 1, logged: r.logged, summary: d.action === "create" ? `Read ${claim.id} into ${plural(lineIds.length, "line", "lines")} and handed them to matching.` : `Read ${claim.id} and escalated it to the Claims Analyst: ${d.reasons.join(" ")}`, error: null };
    if (d.action !== "create") return [intake];
    // Matching starts on the new lines: the Settler first, then the Exception Worker on what it could not settle.
    return [intake, await runAgent("straight_through_settler", services, clock, { kind: "event", event: "line.matched" }), await runAgent("exception_worker", services, clock, { kind: "event", event: "line.failed_match" })];
  } catch (e) {
    return [report(r, "failed", e instanceof Error ? e.message : String(e))];
  }
}

/**
 * Claim Intake reads a deduction (rebase T3.4, design v2 §2.7 Intake, D36): from a statement, the Retail Partner's portal
 * claim (its own upload, read here in the analyst's session), email or WhatsApp (simulated). The rule decides create or
 * escalate (the deduction is created at Intake either way; escalate names the reasons for the Claims Analyst); matching
 * is the next step, on the deduction's record. Switched off, the document waits and nothing is created. A document typed
 * by hand is the analyst's own intake, not Claim Intake's.
 */
export async function readDeduction(input: DeductionIntakeInput, services: Services, clock: AgentClock): Promise<{ report: AgentRunReport; claimId: Id | null }> {
  const r = await start(services, "claim_intake", clock, { kind: "event", event: "document.received" });
  const policy = policyFor(r.w, "claim_intake");
  if (!policy.enabled) return { report: { agent: "claim_intake", status: "off", checked: 1, logged: [], summary: `${AGENTS.claim_intake.name} is switched off: ${input.documentName} waits in its channel for the Claims Analyst.`, error: null }, claimId: null };
  r.checked = 1;
  try {
    const d = deductionIntakeDecision({ intakeConfidence: input.intakeConfidence, documentTotal: input.statementAmount, lineAmounts: input.lines.map((l) => l.claimedAmount), hasAccount: (input.partnerId ?? input.settlementAccount ?? null) !== null, policy });
    const claim = await services.claims.intakeDeduction(input, agentActor("claim_intake"));
    await refresh(r);
    const lineIds = r.w.claimLines.filter((l) => l.claimId === claim.id).map((l) => l.id);
    const channel = claim.deduction === undefined ? input.channel : input.channel === "portal_claim" ? "portal claim" : input.channel === "statement" ? "statement deduction" : `${input.channel}, simulated`;
    await log(r, { agent: "claim_intake", move: "deduction_intake", decision: d, document: input.documentName, channel, partnerId: claim.partnerId, claimId: claim.id, lineIds });
    const summary = d.action === "create" ? `Read ${claim.id} into ${plural(lineIds.length, "line", "lines")} (${formatAed(input.statementAmount)}): it waits at Intake for matching.` : `Read ${claim.id} and escalated it to the Claims Analyst: ${d.reasons.join(" ")}`;
    return { report: { agent: "claim_intake", status: "ran", checked: 1, logged: r.logged, summary, error: null }, claimId: claim.id };
  } catch (e) {
    return { report: report(r, "failed", e instanceof Error ? e.message : String(e)), claimId: null };
  }
}

// ── The morning catch-up: agents run when the first person opens the app each day ──────────────────────────────
// There is no server: nothing runs while nobody has the app open. An agent the admin puts in the catch-up (its policy
// value catchUp = 1, off by default) runs when the first internal user opens the app on a new Dubai day, with the
// trigger below. Its runs are logged like any other, and a second person opening the app finds today's runs on
// record and runs nothing (the runs are idempotent anyway, so nothing is ever done twice).

export const CATCH_UP_EVENT = "catch_up.first_open";

/** The agents in the catch-up, in the day's order: switched on and marked for it. */
export function catchUpAgents(w: Pick<World, "agentPolicies">): AgentKey[] {
  return RUN_ORDER.filter((a) => {
    const p = policyFor(w, a);
    return p.enabled && p.values.catchUp === 1;
  });
}

/** The latest catch-up run on this Dubai day, if any agent logged one (the day is asOf's calendar date). */
export function catchUpRanToday(w: Pick<World, "agentRuns">, asOf: string): AgentRun | null {
  const day = asOf.slice(0, 10);
  const today = w.agentRuns.filter((r) => r.trigger.event === CATCH_UP_EVENT && r.at.slice(0, 10) === day);
  return today.sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

/** Runs today's catch-up once: the marked agents in order. Returns [] when none is marked or today's already ran. */
export async function runCatchUp(services: Services, clock: AgentClock, opts: { force?: boolean } = {}): Promise<AgentRunReport[]> {
  const w = await readKeys(services, ["agentPolicies", "agentRuns"] as const);
  if (opts.force !== true && catchUpRanToday(w, toDubaiIso(clock.now())) !== null) return [];
  const out: AgentRunReport[] = [];
  for (const agent of catchUpAgents(w)) out.push(await runAgent(agent, services, clock, { kind: "clock", event: CATCH_UP_EVENT }));
  return out;
}
