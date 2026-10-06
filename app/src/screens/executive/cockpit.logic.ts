// The Executive cockpit's view model (Act 1). Every figure is computed by the 2C engines from records at render
// time; nothing here reads a stored metric. Stored agent runs are shown as records.
import {
  caughtBeforePayment, claimCycleFromDecisions, envelopePosition, evidenceCoverage, exceptionQueue, overClaimsByPartner, PILOT_TARGETS, previewAmount, reviewablePromotionIds,
  reviewedBeforeNext, type CockpitWorld, type ExceptionItem
} from "@/domain/engines";
import type { EnvelopeTone, Id, World } from "@/domain/types";
import { formatAed, formatPct } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import type { EnvelopeFigures } from "@/ui/signature/geometry";
import { overnightWork, type OvernightWork } from "../shared/agentActivity.logic";
import { mechanicReturns, type MechanicReturnRow } from "../shared/returns.logic";

export const COCKPIT_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "settlements", "disputes", "scorecards",
  "skus", "categories", "supportEnvelopes", "principals", "retailPartners", "agentRuns", "activity"
] as const;
export type CockpitSlice = Pick<World, (typeof COCKPIT_KEYS)[number]>;

export type InstrumentKey = "cycle" | "evidence" | "caught" | "reviewed";
export interface InstrumentView {
  key: InstrumentKey;
  label: string;
  value: string;
  progress: number;
  target?: number;
  tone: "proof" | "attention" | "critical" | "primary";
  note: string;
}

export interface CockpitView {
  instruments: InstrumentView[];
  overnight: OvernightWork;
  overClaims: Array<{ partnerId: Id; name: string; amount: number; topClaimId: Id | null }>;
  exceptions: Array<ExceptionItem & { partnerName: string; description: string }>;
  exceptionCount: number;
  exceptionValue: number;
  spend: Array<{ key: "planned" | "committed" | "claimed" | "settled" | "recovered"; label: string; amount: number }>;
  leakage: Array<{ month: string; label: string; amount: number }>;
  envelopes: Array<{ principalId: Id; name: string; rows: Array<{ envelopeId: Id; name: string; figures: EnvelopeFigures; utilisation: number; tone: EnvelopeTone }> }>;
  mechanics: MechanicReturnRow[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** The last `n` Dubai calendar months up to asOf, oldest first, as "YYYY-MM". */
export function lastMonths(asOf: string, n: number): string[] {
  let y = Number(asOf.slice(0, 4));
  let m = Number(asOf.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

function instruments(w: CockpitWorld & Pick<World, "activity">, realAsOf: string, queueValue: number): InstrumentView[] {
  // T3.2-09: the claim cycle reads the line decisions of record (Decided_At), as the Desk does; a live clearing counts at once.
  const cycle = claimCycleFromDecisions(w);
  const coverage = evidenceCoverage(w);
  const caught = caughtBeforePayment(w);
  // Real time, never the presenter fast-forward (M9/D70): otherwise Act 9's jump into Ramadan would count its own
  // promotions as "next cycle" and drift the pilot's historical review rate.
  const reviewed = reviewedBeforeNext(w, realAsOf);
  const threshold = w.policies[0]?.evidenceCoverageThreshold ?? 0.9;
  const days = cycle.averageDays;
  const scale = PILOT_TARGETS.claimCycleDays * 2;
  const inTime = reviewed.due.filter((d) => d.inTime).length;
  const caughtBase = caught.caught + queueValue;
  return [
    {
      key: "cycle",
      label: "Claim validation cycle",
      value: days === null ? "No decided claims" : `${days.toFixed(1)} days`,
      progress: days === null ? 0 : Math.min(1, days / scale),
      target: PILOT_TARGETS.claimCycleDays / scale,
      tone: days !== null && days <= PILOT_TARGETS.claimCycleDays ? "proof" : "attention",
      note: `Target ${PILOT_TARGETS.claimCycleDays} days · ${cycle.claims.length} claims decided`
    },
    {
      key: "evidence",
      label: "Spend with evidence",
      value: formatPct(coverage.share, 1),
      progress: coverage.share,
      target: PILOT_TARGETS.evidenceCoverage,
      tone: coverage.share >= PILOT_TARGETS.evidenceCoverage ? "proof" : coverage.share >= threshold ? "attention" : "critical",
      note: `${formatAed(coverage.held, { compact: true })} held by the evidence gate`
    },
    {
      key: "caught",
      label: "Caught before payment",
      value: formatAed(caught.caught, { compact: true }),
      progress: caughtBase > 0 ? caught.caught / caughtBase : 1,
      tone: "primary",
      note: `${formatAed(caught.recovered, { compact: true })} recovered · ${formatAed(queueValue, { compact: true })} still at risk`
    },
    {
      key: "reviewed",
      label: "Reviewed before next cycle",
      value: reviewed.share === null ? "Nothing due" : formatPct(reviewed.share),
      progress: reviewed.share ?? 0,
      target: PILOT_TARGETS.reviewedBeforeNext,
      tone: reviewed.share !== null && reviewed.share >= PILOT_TARGETS.reviewedBeforeNext ? "proof" : "attention",
      note: `${inTime} of ${reviewed.due.length} in time · target ${formatPct(PILOT_TARGETS.reviewedBeforeNext)}`
    }
  ];
}

/**
 * `asOf` drives execution, evidence and envelope positions: everything that should move with the presenter's Act 9
 * fast-forward. `realAsOf` is the un-forwarded clock (M9/D70): overnight agent work, the 90-day over-claims, monthly
 * leakage and the "reviewed before next cycle" pilot metric summarise activity from before the demo, not the live
 * field state, so a fast-forward must not empty or misdate them.
 */
export function cockpitView(w: CockpitSlice, asOf: string, realAsOf: string): CockpitView {
  const queue = exceptionQueue(w);
  const queueValue = sum(queue.map((x) => x.valueAtRisk));
  const partnerName = (id: Id) => w.retailPartners.find((p) => p.id === id)?.name ?? id;

  // Over-claims: the 2C engine per partner, over a rolling 90 days of real time so the answer holds on any demo date.
  const from = toDubaiIso(Date.parse(realAsOf) - 90 * DAY_MS);
  const atRisk = new Map(queue.map((x) => [x.claimLineId, x.valueAtRisk]));
  const claimOver = (claimId: Id) => sum(w.claimLines.filter((l) => l.claimId === claimId).map((l) => l.disputedAmount + l.recoveredAmount + l.writtenOffAmount + (atRisk.get(l.id) ?? 0)));
  const overClaims = overClaimsByPartner(w, { from, to: realAsOf })
    .filter((x) => x.amount > 0)
    .map((x) => {
      const top = w.claims.filter((c) => c.partnerId === x.partnerId && c.status !== "void" && c.receivedAt >= from && c.receivedAt <= realAsOf).map((c) => ({ id: c.id, amount: claimOver(c.id) })).sort((a, b) => b.amount - a.amount)[0];
      return { partnerId: x.partnerId, name: partnerName(x.partnerId), amount: x.amount, topClaimId: top !== undefined && top.amount > 0 ? top.id : null };
    });

  const exceptions = queue.slice(0, 5).map((x) => ({ ...x, partnerName: partnerName(x.partnerId), description: w.claimLines.find((l) => l.id === x.claimLineId)?.description ?? x.claimLineId }));

  // Trade spend from planned to recovered: envelope positions over every envelope, plus drafts and recoveries.
  const positions = w.supportEnvelopes.map((env) => envelopePosition(env, w));
  const drafts = sum(w.promotions.map(previewAmount));
  const caught = caughtBeforePayment(w);
  const spend: CockpitView["spend"] = [
    { key: "planned", label: "Planned, drafts included", amount: sum(positions.map((p) => p.committed)) + drafts },
    { key: "committed", label: "Committed", amount: sum(positions.map((p) => p.committed)) },
    { key: "claimed", label: "Claimed by retailers", amount: sum(positions.map((p) => p.claimed)) },
    { key: "settled", label: "Settled", amount: sum(positions.map((p) => p.settled)) },
    { key: "recovered", label: "Recovered before payment", amount: caught.recovered }
  ];

  // Leakage caught per month: value stopped by line disputes, by the month each was raised (real time).
  const leakage = lastMonths(realAsOf, 6).map((month) => ({
    month,
    label: MONTHS[Number(month.slice(5, 7)) - 1],
    amount: sum(w.disputes.filter((d) => d.claimLineId !== null && d.raisedAt.slice(0, 7) === month).map((d) => d.amount))
  }));

  const envelopes = w.principals.map((pr) => ({
    principalId: pr.id,
    name: pr.name,
    rows: w.supportEnvelopes
      .filter((e) => e.principalId === pr.id)
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
      .map((e) => {
        const pos = positions[w.supportEnvelopes.indexOf(e)];
        return { envelopeId: e.id, name: e.name, figures: { cap: pos.cap, committed: pos.committed, claimed: pos.claimed, settled: pos.settled }, utilisation: pos.utilisation, tone: pos.tone };
      })
  }));

  // Return by mechanic across every reviewed promotion (uplift engine), headlined in incremental cases per AED 1,000.
  const mechanics = mechanicReturns(w, reviewablePromotionIds(w, asOf));

  return { instruments: instruments(w, realAsOf, queueValue), overnight: overnightWork(w, realAsOf), overClaims, exceptions, exceptionCount: queue.length, exceptionValue: queueValue, spend, leakage, envelopes, mechanics };
}
