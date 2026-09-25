// Commercial Finance's landing, Funds control (EXPERIENCE §4.4, Act 7): every envelope by brand owner and period with its
// position (cap, committed, claimed, settled, available), the plans still being drafted on it, the Budget Guardian's
// alerts with its proposed reallocation, and what waits on the funds step. Positions, the Guardian's decision and the
// funds risk are computed by the 2C engines now; the Guardian's stored run is a record, shown "at the time of the run".
import { authorityForPromotion, envelopePosition, envelopeTone, thresholdsFromPolicy, type EnvelopePosition, type RiskBand } from "@/domain/engines";
import type { EnvelopeTone, Id, Promotion, SupportEnvelope } from "@/domain/types";
import { formatDate, formatPct } from "@/lib/format";
import { STATUS_LABEL } from "../trade/calendar.logic";
import { AT_APPROVAL, envelopeImpact, envelopeShortName, guardianView, IN_PROGRESS, riskView, routeView, type ApprovalSlice, type GuardianView } from "../shared/approval.logic";
import { personName } from "../shared/people";

export { APPROVAL_KEYS as FUNDS_KEYS } from "../shared/approval.logic";

export interface EnvelopePromotion {
  id: Id;
  name: string;
  partnerName: string;
  status: string;
  spend: number;
  /** Counts in committed (approved or pending, BR2); otherwise a plan still being drafted. */
  committing: boolean;
}

export interface EnvelopeRow {
  id: Id;
  name: string;
  shortName: string;
  periodText: string;
  position: EnvelopePosition;
  /** Of committed, what still waits on an approval step. */
  awaitingApproval: number;
  /** Drafts and sent-back plans on the envelope: not committed yet, shown as "in drafts". */
  pipeline: number;
  pipelineCount: number;
  withPipeline: number;
  pct: string;
  pctWithPipeline: string;
  /** The tone with the plans in progress: the envelope is at risk from attention up. */
  tone: EnvelopeTone;
  atRisk: boolean;
  promotions: EnvelopePromotion[];
}

export interface EnvelopeGroup {
  principalId: Id;
  name: string;
  rows: EnvelopeRow[];
}

export interface GuardianAlert {
  envelope: EnvelopeRow;
  /** The plan the Guardian checks: the one it last ran on if still in progress, else the newest plan in progress. */
  trigger: { promotion: Promotion; statusLabel: string; partnerName: string; ownerName: string; pct: string; awaitingFunds: boolean; step: string } | null;
  guardian: GuardianView | null;
}

export interface AwaitingItem {
  id: Id;
  name: string;
  partnerName: string;
  amount: number;
  envelopeShort: string;
  envelopePct: string;
  envelopeTone: EnvelopeTone;
  riskScore: number;
  riskBand: RiskBand;
  riskLabel: string;
  next: string;
}

export interface FundsView {
  groups: EnvelopeGroup[];
  totals: { cap: number; committed: number; committedShare: number; available: number; pipeline: number; envelopes: number; principals: number };
  atRisk: EnvelopeRow[];
  awaiting: { items: AwaitingItem[]; value: number };
  alerts: GuardianAlert[];
}

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Jan to Jun 2027" for a half-year envelope; the full dates otherwise. */
export function periodText(e: Pick<SupportEnvelope, "periodStart" | "periodEnd">): string {
  const [y1, m1] = e.periodStart.slice(0, 7).split("-").map(Number);
  const [y2, m2] = e.periodEnd.slice(0, 7).split("-").map(Number);
  if (y1 === y2 && e.periodStart.slice(8, 10) === "01") return `${MONTH[m1 - 1]} to ${MONTH[m2 - 1]} ${y2}`;
  return `${formatDate(e.periodStart)} to ${formatDate(e.periodEnd)}`;
}

function envelopeRow(w: ApprovalSlice, e: SupportEnvelope): EnvelopeRow {
  const thresholds = w.policies[0] === undefined ? undefined : thresholdsFromPolicy(w.policies[0]);
  const position = envelopePosition(e, w, { thresholds });
  const onIt = w.promotions.filter((p) => p.envelopeId === e.id && p.status !== "rejected" && p.status !== "withdrawn");
  const drafts = onIt.filter((p) => IN_PROGRESS.has(p.status));
  const pipeline = drafts.reduce((a, p) => a + p.plannedSpend, 0);
  const withPipeline = e.cap > 0 ? (position.committed + pipeline) / e.cap : 0;
  const tone = envelopeTone(withPipeline, thresholds);
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  return {
    id: e.id,
    name: e.name,
    shortName: envelopeShortName(e.name),
    periodText: periodText(e),
    position,
    awaitingApproval: onIt.filter((p) => p.status === "pending_funds" || p.status === "pending_authority").reduce((a, p) => a + p.plannedSpend, 0),
    pipeline,
    pipelineCount: drafts.length,
    withPipeline,
    pct: formatPct(position.utilisation),
    pctWithPipeline: formatPct(withPipeline),
    tone,
    atRisk: tone !== "normal",
    promotions: onIt
      .map((p) => ({ id: p.id, name: p.name, partnerName: partner(p.partnerId), status: STATUS_LABEL[p.status], spend: p.plannedSpend, committing: position.committingPromotionIds.includes(p.id) }))
      .sort((a, b) => Number(b.committing) - Number(a.committing) || b.spend - a.spend || a.id.localeCompare(b.id))
  };
}

/**
 * The plan the Guardian checks on an at-risk envelope. It runs on plans being built (drafts and sent-back plans); a plan it
 * ran on stays its trigger while that plan waits at an approval step, so the proposal is still in front of Commercial
 * Finance. Its stored run wins; otherwise the newest plan in progress. Null when only committed plans fill the envelope.
 */
export function triggerPlan(w: ApprovalSlice, envelopeId: Id): Promotion | null {
  const ran = new Set(w.agentRuns.filter((r) => r.agent === "budget_guardian").flatMap((r) => r.recordsTouched.filter((t) => t.kind === "promotion").map((t) => t.id)));
  const open = w.promotions.filter((p) => p.envelopeId === envelopeId && (IN_PROGRESS.has(p.status) || (AT_APPROVAL.has(p.status) && ran.has(p.id))));
  const withRun = open.filter((p) => ran.has(p.id));
  const pool = withRun.length > 0 ? withRun : open;
  return [...pool].sort((a, b) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt) || b.id.localeCompare(a.id))[0] ?? null;
}

/** Where the trigger plan stands, for Commercial Finance. */
function triggerStep(w: ApprovalSlice, p: Promotion, ownerName: string): string {
  if (p.status === "pending_funds") return "Waiting on your funds step.";
  if (p.status === "pending_authority") {
    const a = authorityForPromotion(p, w);
    const r = routeView(w, p, a);
    return `Funds approved; with ${r.approverName ?? r.approverTitle ?? "the approver"} at the authority step.`;
  }
  return `Reaches your funds step when ${ownerName} ${p.status === "sent_back" ? "resubmits" : "submits"} it.`;
}

export function fundsView(w: ApprovalSlice, asOf: string): FundsView {
  const envelopes = w.supportEnvelopes.filter((e) => e.status === "approved").sort((a, b) => a.principalId.localeCompare(b.principalId) || a.periodStart.localeCompare(b.periodStart));
  const rows = envelopes.map((e) => envelopeRow(w, e));
  const groups: EnvelopeGroup[] = [...new Set(envelopes.map((e) => e.principalId))].map((pid) => ({
    principalId: pid,
    name: w.principals.find((x) => x.id === pid)?.name ?? pid,
    rows: rows.filter((r) => envelopes.find((e) => e.id === r.id)?.principalId === pid)
  }));
  const cap = rows.reduce((a, r) => a + r.position.cap, 0);
  const committed = rows.reduce((a, r) => a + r.position.committed, 0);
  const atRisk = rows.filter((r) => r.atRisk).sort((a, b) => b.withPipeline - a.withPipeline);

  const awaitingPromos = w.promotions.filter((p) => p.status === "pending_funds").sort((a, b) => b.plannedSpend - a.plannedSpend || a.id.localeCompare(b.id));
  const items: AwaitingItem[] = awaitingPromos.map((p) => {
    const env = envelopeImpact(w, p);
    const risk = riskView(w, p);
    const a = authorityForPromotion(p, w);
    const route = routeView(w, p, a);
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
      next: route.approverTitle ?? "No authority step"
    };
  });

  const alerts: GuardianAlert[] = atRisk.map((row) => {
    const p = triggerPlan(w, row.id);
    if (p === null) return { envelope: row, trigger: null, guardian: null };
    const env = envelopeImpact(w, p);
    const ownerName = personName(w.people, p.ownerId);
    return {
      envelope: row,
      trigger: {
        promotion: p,
        statusLabel: STATUS_LABEL[p.status],
        partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
        ownerName,
        pct: env.pct,
        awaitingFunds: p.status === "pending_funds",
        step: triggerStep(w, p, ownerName)
      },
      guardian: guardianView(w, p, env.position, asOf)
    };
  });

  return {
    groups,
    totals: { cap, committed, committedShare: cap > 0 ? committed / cap : 0, available: cap - committed, pipeline: rows.reduce((a, r) => a + r.pipeline, 0), envelopes: rows.length, principals: groups.length },
    atRisk,
    awaiting: { items, value: items.reduce((a, i) => a + i.amount, 0) },
    alerts
  };
}
