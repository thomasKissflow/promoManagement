// The principal's proof acceptance (rebase T3.4, design v2 §2.4 ACT.P_ACCEPT, §4 Principal Reporter, §5 Principal; Act
// 4; D59): the activities this principal co-funds whose round is posted and waits on its acceptance. The proof pack the
// Principal Reporter assembles by rules: the claimed lines with the proof on each, the verified shelf photos, and the
// posted documents the principal may see (its own recovery document and the customer credit note's total; the
// distributor's internal share and margin stay hidden, as P_ACCEPT's hidden fields do). Accept goes on to review or
// completes; Dispute needs a reason, and the reason's route decides who reviews it, shown before the principal sends it.
import { disputeRouteFor, isTradeActivity, isVerified, principalDisputePlan } from "@/domain/engines";
import {
  ACTIVITY_LABELS, CONFIG_LABELS, POSTING_LABELS, type DisputeRouteReason, type Evidence, type Id, type PostingSetFields, type Settlement, type TradeActivity, type World
} from "@/domain/types";
import { actingAs, spineOf, stageLabel, type ActingAs, type SpineStep } from "../shared/activity.logic";
import { PROOF_DISPUTE_STAGES } from "../shared/proofDisputes.logic";
import { roundLabel } from "../shared/postingDocs.logic";

export const PROOF_KEYS = ["promotions", "promotionLines", "people", "principals", "retailPartners", "stores", "skus", "brands", "mechanics", "evidence", "settlements", "stageMap", "disputeRoutes"] as const;
export type ProofSlice = Pick<World, (typeof PROOF_KEYS)[number]>;

export interface ProofQueueItem {
  id: Id;
  name: string;
  partnerName: string;
  /** Posted (customer side) over the activity's posted rounds. */
  posted: number;
  cofundingPct: number | null;
  stageLabel: string;
  since: string | null;
}

export interface ProofLine {
  lineId: Id;
  item: string;
  claimed: number;
  proofRef: string | null;
  proofStatus: string;
  photos: number;
}

export interface PrincipalDocument {
  setId: Id;
  round: string;
  label: string;
  amount: number;
  erpDocNo: string | null;
  preRebase: boolean;
}

export interface RouteOption {
  reason: DisputeRouteReason;
  label: string;
  /** "Level 3 review (Nadia Khoury), then back to you". */
  goesTo: string;
  redirected: string | null;
}

export interface ProofSelection {
  activity: TradeActivity;
  partnerName: string;
  stageLabel: string;
  atAcceptance: boolean;
  spine: SpineStep[];
  lines: ProofLine[];
  photos: Array<{ evidence: Evidence; storeName: string }>;
  claimed: number;
  posted: number;
  documents: PrincipalDocument[];
  acting: ActingAs | null;
  routes: RouteOption[];
  /** The decision on record (accepted, or disputed with its route and the review's response). */
  outcome: { text: string; response: string | null } | null;
}

export interface ProofView {
  principalName: string;
  waiting: ProofQueueItem[];
  inDispute: ProofQueueItem[];
  accepted: ProofQueueItem[];
  selectedId: Id | null;
  selected: ProofSelection | null;
  stats: { waiting: number; posted: number; inDispute: number; accepted: number };
}

type PostedSet = Settlement & { postingSet: PostingSetFields };
const postedSetsOf = (w: Pick<World, "settlements">, id: Id): PostedSet[] =>
  w.settlements.filter((s): s is PostedSet => s.postingSet?.activityId === id && s.postingSet.parkStatus === "posted").sort((a, b) => a.postingSet.round - b.postingSet.round);
const postedGross = (w: Pick<World, "settlements">, id: Id) => Math.round(postedSetsOf(w, id).reduce((a, s) => a + s.postingSet.totalGross, 0) * 100) / 100;

function item(w: ProofSlice, p: TradeActivity): ProofQueueItem {
  return {
    id: p.id, name: p.name, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, posted: postedGross(w, p.id), cofundingPct: p.tradeActivity.cofundingPct,
    stageLabel: stageLabel(w, p.tradeActivity.stageCode), since: p.tradeActivity.stageEnteredAt
  };
}

/** The documents of a round the principal sees: the credit note's total and its own recovery document (P_ACCEPT hides the distributor's share and margin). */
export const PRINCIPAL_VISIBLE_DOCUMENTS: ReadonlySet<string> = new Set(["customer_credit_note", "principal_debit_note", "principal_fund_draw"]);

/** The principal's own documents a posted round carries (its recovery document) and the credit note's total. */
function principalDocuments(sets: readonly PostedSet[]): PrincipalDocument[] {
  return sets.flatMap((s) =>
    s.postingSet.lines
      .filter((l) => PRINCIPAL_VISIBLE_DOCUMENTS.has(l.document))
      .map((l) => ({ setId: s.id, round: roundLabel(s.postingSet), label: POSTING_LABELS.document[l.document], amount: l.amountGross, erpDocNo: l.erpDocNo, preRebase: s.postingSet.preRebase }))
  );
}

/** Where each dispute reason goes for this activity (D59), before the principal sends it. */
export function routeOptions(w: ProofSlice, p: TradeActivity): RouteOption[] {
  const acc = p.tradeActivity.acceptance;
  const names = (ids: readonly Id[]) => ids.map((x) => w.people.find((y) => y.id === x)?.name ?? x).join(" or ");
  return (Object.keys(CONFIG_LABELS.disputeReason) as DisputeRouteReason[]).flatMap((reason) => {
    const route = disputeRouteFor(w.disputeRoutes, reason);
    if (route === undefined || route.reason !== reason) return [];
    const plan = principalDisputePlan(route, { disputeApproverIds: acc?.disputeApproverIds ?? [] });
    const first = plan.routeTo === "finance" ? "Commercial Finance" : plan.routeTo === "initiator" ? `the initiator (${names([p.ownerId])})` : `level 3 (${names(acc?.disputeApproverIds ?? [])})`;
    const extra = plan.requiresExtraApproval ? `, then the extra approval (${names(acc?.disputeExtraApproverIds ?? []) || "level 4"})` : "";
    return [{ reason, label: route.label, goesTo: `Reviewed by ${first}${extra}, then back to you. Reply due in ${plan.slaDays} days.`, redirected: plan.redirected }];
  });
}

export function proofView(w: ProofSlice, principalId: Id, id: Id | undefined, sessionPersonId: Id): ProofView {
  const own = w.promotions.filter(isTradeActivity).filter((p) => p.principalId === principalId);
  const byAge = (a: ProofQueueItem, b: ProofQueueItem) => (a.since ?? "").localeCompare(b.since ?? "") || a.id.localeCompare(b.id);
  const waiting = own.filter((p) => p.tradeActivity.stageCode === "ACT.P_ACCEPT").map((p) => item(w, p)).sort(byAge);
  const inDispute = own.filter((p) => PROOF_DISPUTE_STAGES.includes(p.tradeActivity.stageCode)).map((p) => item(w, p)).sort(byAge);
  const accepted = own.filter((p) => p.tradeActivity.acceptance?.outcome === "accepted").map((p) => item(w, p)).sort(byAge);
  const selectedId = id ?? waiting[0]?.id ?? inDispute[0]?.id ?? null;
  const p = own.find((x) => x.id === selectedId);
  let selected: ProofSelection | null = null;
  if (p !== undefined) {
    const ta = p.tradeActivity;
    const evidence = w.evidence.filter((e) => e.promotionId === p.id && isVerified(e));
    const storeName = (sid: Id) => w.stores.find((s) => s.id === sid)?.name ?? sid;
    const lines = w.promotionLines
      .filter((l) => l.promotionId === p.id && (l.tradeLine?.claim.claimAmountGross ?? 0) > 0)
      .map((l): ProofLine => {
        const c = l.tradeLine?.claim;
        const sku = l.skuId === null ? null : w.skus.find((s) => s.id === l.skuId)?.name;
        return {
          lineId: l.id, item: l.storeId !== null ? storeName(l.storeId) : (sku ?? l.tradeLine?.description ?? l.note ?? l.id), claimed: c?.claimAmountGross ?? 0, proofRef: c?.proofRef ?? null,
          proofStatus: ACTIVITY_LABELS.proofStatus[c?.proofStatus ?? "none"], photos: l.storeId === null ? 0 : evidence.filter((e) => e.storeId === l.storeId).length
        };
      });
    const acc = ta.acceptance;
    const sets = postedSetsOf(w, p.id);
    selected = {
      activity: p,
      partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
      stageLabel: stageLabel(w, ta.stageCode),
      atAcceptance: ta.stageCode === "ACT.P_ACCEPT",
      spine: spineOf(p, w),
      lines,
      // Every verified photo (story-05): the screen shows the first nine and a "Show all" control, never a silent cap.
      photos: evidence.map((e) => ({ evidence: e, storeName: storeName(e.storeId) })),
      claimed: Math.round(lines.reduce((a, l) => a + l.claimed, 0) * 100) / 100,
      posted: postedGross(w, p.id),
      documents: principalDocuments(sets),
      acting: ta.stageCode === "ACT.P_ACCEPT" ? actingAs(p, w, sessionPersonId) : null,
      routes: routeOptions(w, p),
      outcome:
        acc === undefined || acc.outcome === null
          ? null
          : acc.outcome === "accepted"
            ? { text: `Accepted${acc.decidedAt !== null ? ` on ${acc.decidedAt.slice(0, 10)}` : ""}: now at ${stageLabel(w, ta.stageCode)}`, response: null }
            : { text: `Disputed (${CONFIG_LABELS.disputeReason[acc.disputeReason as DisputeRouteReason] ?? acc.disputeReason ?? ""}): with ${stageLabel(w, ta.stageCode)}`, response: acc.disputeResponse }
    };
  }
  return {
    principalName: w.principals.find((x) => x.id === principalId)?.name ?? principalId,
    waiting,
    inDispute,
    accepted,
    selectedId,
    selected,
    stats: { waiting: waiting.length, posted: waiting.reduce((a, i) => a + i.posted, 0), inDispute: inDispute.length, accepted: accepted.length }
  };
}

