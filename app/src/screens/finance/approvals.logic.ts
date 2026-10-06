// Commercial Finance's Approvals, the funds step (EXPERIENCE §4.4, Act 7): the promotions waiting on the funds step,
// largest first, and for the one open its amount, envelope impact, funds risk with its parts, the Budget Guardian's
// proposal and where it goes next from the routing of record. Approving calls tradeActivities.approve at ACT.FUNDS (D101).
import type { Id, World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { isTradeActivity, pendingStep, planStanding } from "@/domain/engines";
import { actingAs, activityRoute, type ActingAs, type ActivityRouteView } from "../shared/activity.logic";
import { approvalFacts, DECISION_LABEL, envelopeImpact, meanDays, riskView, type ApprovalFacts, type ApprovalSlice } from "../shared/approval.logic";
import { statusLabelOf } from "../trade/calendar.logic";

export interface FundsQueueItem {
  id: Id;
  name: string;
  partnerName: string;
  amount: number;
  envelopeShort: string;
  envelopePct: string;
  envelopeTone: ApprovalFacts["envelope"]["tone"];
  riskScore: number;
  riskBand: ApprovalFacts["risk"]["band"];
  riskLabel: string;
  submittedAt: string | null;
}

export interface FundsDecision {
  id: Id;
  name: string;
  decision: string;
  at: string;
  note: string | null;
  status: string;
}

export interface ApprovalsView {
  queue: FundsQueueItem[];
  /** The promotion open beside the queue: the one in the URL, else the first in the queue. */
  selectedId: Id | null;
  facts: ApprovalFacts | null;
  /** The trade activity's route of record and who acts on the funds step (rebase T2.4); null before the rebase. */
  activity: FundsActivity | null;
  /** The funds decisions this person made, newest first. */
  recent: FundsDecision[];
  stats: { awaiting: number; value: number; highestPct: { pct: string; envelope: string } | null; avgDays: number | null; decided: number; sentBack: number };
}

export interface FundsActivity {
  route: ActivityRouteView;
  acting: ActingAs | null;
  /** "Goes to Farah Mansour, Key Account Lead (level 1) next". */
  next: string;
  /** "Farah Mansour, Key Account Lead" — who decides after the funds step. */
  nextWho: string | null;
  /** "Key Account Lead · level 1". */
  nextShort: string;
}

/** After funds review, from the routing of record: the first level that runs, else the principal, else approval. */
export function fundsActivity(w: ApprovalSlice, id: Id, personId: Id, asOf: string): FundsActivity | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p)) return null;
  const route = activityRoute(p, w, asOf);
  const i = route.steps.findIndex((s) => s.key === "funds");
  const after = route.steps[i + 1] ?? route.steps.find((s) => s.key !== "submit" && s.key !== "funds");
  const lvl = after !== undefined && /^l\d$/.test(after.key) ? Number(after.key.slice(1)) : null;
  const nextWho = after === undefined || after.key === "approved" ? null : after.key === "principal" ? `${after.who}, ${after.role}` : `${after.who}, ${after.role}`;
  return {
    route,
    acting: actingAs(p, w, personId),
    next: after === undefined || after.key === "approved" ? "Approved next: the agreement is issued" : after.key === "principal" ? `Goes to ${after.who} for principal approval next` : `Goes to ${after.who}, ${after.role} (level ${lvl}) next`,
    nextWho,
    nextShort: after === undefined || after.key === "approved" ? "Approved" : after.key === "principal" ? "Principal approval" : `${after.role} · level ${lvl}`
  };
}

export function fundsQueue(w: ApprovalSlice): FundsQueueItem[] {
  return w.promotions
    .filter((p) => pendingStep(p) === "funds")
    .sort((a, b) => b.plannedSpend - a.plannedSpend || a.id.localeCompare(b.id))
    .map((p) => {
      const env = envelopeImpact(w, p);
      const risk = riskView(w, p);
      return {
        id: p.id,
        name: p.name,
        partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
        amount: p.plannedSpend,
        envelopeShort: env.shortName,
        envelopePct: env.pct,
        envelopeTone: env.tone,
        riskScore: risk.score,
        riskBand: risk.band,
        riskLabel: risk.bandLabel,
        submittedAt: p.submittedAt
      };
    });
}

export function recentFundsDecisions(w: Pick<World, "promotions">, personId: Id, limit = 5): FundsDecision[] {
  return w.promotions
    .flatMap((p) => p.approvals.filter((a) => a.step === "funds" && a.byId === personId).map((a) => ({ id: p.id, name: p.name, decision: DECISION_LABEL[a.decision], at: a.at, note: a.note, status: statusLabelOf(p) })))
    .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** Submission to this person's funds decision, over every funds decision they made (days, one decimal). */
export function averageFundsDecisionDays(w: Pick<World, "promotions">, personId: Id): { days: number | null; count: number } {
  const pairs = w.promotions.flatMap((p) => p.approvals.filter((a) => a.step === "funds" && a.byId === personId && p.submittedAt !== null).map((a) => [p.submittedAt as string, a.at] as const));
  return { days: meanDays(pairs), count: pairs.length };
}

/**
 * A note Commercial Finance can start from, built by code from the computed facts (not AI): the envelope position,
 * the Guardian's proposal and the funds risk, e.g. "Approved at AED 610,000 with Halden FY27 H1 at 97%. …".
 */
export function suggestedFundsNote(f: ApprovalFacts): string {
  const parts = [`Approved at ${formatAed(f.promotion.plannedSpend)} with ${f.envelope.shortName} at ${f.envelope.pct}.`];
  const g = f.guardian.proposal;
  if (g !== null) parts.push(`Move ${formatAed(g.amount)} from ${g.lineId} as the Budget Guardian proposes, to bring it to ${g.afterPct}.`);
  if (f.risk.band !== "low" && f.risk.sentence !== null) parts.push(`${f.risk.sentence}: hold claims to the approved amount.`);
  return parts.join(" ");
}

export function approvalsView(w: ApprovalSlice, id: Id | undefined, personId: Id, asOf: string): ApprovalsView {
  const queue = fundsQueue(w);
  const selectedId = id ?? queue[0]?.id ?? null;
  const facts = selectedId === null ? null : approvalFacts(w, selectedId, asOf);
  const avg = averageFundsDecisionDays(w, personId);
  const top = [...queue].sort((a, b) => Number.parseInt(b.envelopePct, 10) - Number.parseInt(a.envelopePct, 10))[0];
  return {
    queue,
    selectedId,
    facts,
    activity: selectedId === null ? null : fundsActivity(w, selectedId, personId, asOf),
    recent: recentFundsDecisions(w, personId),
    stats: {
      awaiting: queue.length,
      value: queue.reduce((a, q) => a + q.amount, 0),
      highestPct: top === undefined ? null : { pct: top.envelopePct, envelope: top.envelopeShort },
      avgDays: avg.days,
      decided: avg.count,
      sentBack: w.promotions.filter((p) => planStanding(p) === "sent_back").length
    }
  };
}
