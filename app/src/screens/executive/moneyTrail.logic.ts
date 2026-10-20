// Executive's Money trail (analytics, EXPERIENCE §4.1 depth): where the trade money went, from what brand owners
// committed to what was claimed, validated, disputed or caught, and settled. Every figure is computed now from the
// records by the 2C envelope engine and the claim lines' own decided amounts (BR8); nothing here is stored.
import { envelopePosition, settlesMoney } from "@/domain/engines";
import { POSTING_LABELS, type Id, type ParkStatus, type PostingSetFields, type Settlement, type World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { DOCUMENT_ORDER, parkLabel, roundLabel } from "../shared/postingDocs.logic";

export const MONEY_TRAIL_KEYS = ["promotions", "claims", "claimLines", "settlements", "supportEnvelopes", "retailPartners", "principals"] as const;
export type MoneyTrailSlice = Pick<World, (typeof MONEY_TRAIL_KEYS)[number]>;

export type MoneyStageKey = "committed" | "claimed" | "validated" | "caught" | "settled";

export interface MoneyStage {
  key: MoneyStageKey;
  label: string;
  amount: number;
  note: string;
}

export interface MoneyTrailClaimRow {
  id: Id;
  partnerName: string;
  promotionName: string | null;
  claimed: number;
  validated: number;
  disputed: number;
  status: "open" | "closed" | "void";
  statusLabel: string;
}

export interface MoneyTrailView {
  stages: MoneyStage[];
  claims: MoneyTrailClaimRow[];
  totals: { committed: number; claimed: number; validated: number; caught: number; settled: number };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const STATUS_LABEL = { open: "Open", closed: "Closed", void: "Void" } as const;

/** Approved envelopes' committed budgets: the same figure FundsControl totals (BR2, committed = approved + pending). */
function committedTotal(w: MoneyTrailSlice): number {
  return sum(
    w.supportEnvelopes
      .filter((e) => e.status === "approved")
      .map((e) => envelopePosition(e, w).committed)
  );
}

export function moneyTrailView(w: MoneyTrailSlice): MoneyTrailView {
  // Deductions in the Phase 4 claim loop count once their claim and close outcome decide them (D131), not line by line.
  const live = w.claims.filter((c) => c.status !== "void" && c.deduction?.claimRoute == null);
  const liveIds = new Set(live.map((c) => c.id));
  const liveLines = w.claimLines.filter((l) => liveIds.has(l.claimId));
  const committed = committedTotal(w);
  const claimed = sum(liveLines.map((l) => l.claimedAmount));
  const validated = sum(liveLines.map((l) => l.acceptedAmount));
  const caught = sum(liveLines.map((l) => l.disputedAmount + l.recoveredAmount + l.writtenOffAmount));
  // Posted: the money a credit note posted (Simulated ERP). A posting set counts once posted (one reversed before posting
  // never posts, D67/D74; one parked waits at posting approval); a settlement without a set, unless reversed. It equals
  // the postings panel's posted total when every settlement is a posting set (story-01).
  const settled = sum(w.settlements.filter((s) => settlesMoney(s) && (s.postingSet === undefined || s.postingSet.parkStatus === "posted")).map((s) => s.amount));

  const partnerName = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const claims: MoneyTrailClaimRow[] = w.claims
    .map((c) => {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      return {
        id: c.id,
        partnerName: partnerName(c.partnerId),
        promotionName: c.promotionId === null ? null : (w.promotions.find((p) => p.id === c.promotionId)?.name ?? c.promotionId),
        claimed: sum(lines.map((l) => l.claimedAmount)),
        validated: sum(lines.map((l) => l.acceptedAmount)),
        disputed: sum(lines.map((l) => l.disputedAmount)),
        status: c.status,
        statusLabel: STATUS_LABEL[c.status]
      };
    })
    .sort((a, b) => b.claimed - a.claimed || a.id.localeCompare(b.id));

  const stages: MoneyStage[] = [
    { key: "committed", label: "Committed", amount: committed, note: "Approved and pending promotion budgets" },
    { key: "claimed", label: "Claimed", amount: claimed, note: "Retailer debit notes and claims received" },
    { key: "validated", label: "Validated", amount: validated, note: "Accepted as legitimate, by rules or a person" },
    { key: "caught", label: "Disputed or caught", amount: caught, note: "Currently disputed, recovered or written off" },
    { key: "settled", label: "Posted", amount: settled, note: "Credit note posted (Simulated ERP)" }
  ];

  return { stages, claims, totals: { committed, claimed, validated, caught, settled } };
}

/** e.g. "AED 4.8M committed, AED 1.9M claimed back, AED 210K caught before payment." */
export function moneyTrailHeadline(v: MoneyTrailView): string {
  const t = v.totals;
  return `${formatAed(t.committed, { compact: true })} committed, ${formatAed(t.claimed, { compact: true })} claimed back, ${formatAed(t.caught, { compact: true })} disputed or caught before payment.`;
}

// ── Postings: rounds and their documents (rebase T3.4, D54, D67) ───────────────────────────────────────────────────

export interface RoundRow {
  setId: Id;
  activityId: Id;
  activityName: string;
  round: string;
  status: ParkStatus;
  statusLabel: string;
  preRebase: boolean;
  gross: number;
  /** One per document (at most four), in document order. */
  documents: Array<{ label: string; amount: number }>;
  at: string | null;
  note: string | null;
}

export interface PostingTrail {
  rounds: RoundRow[];
  /** Σ Total_Gross of posted rounds (claim packs and the trail sum posted rounds only). */
  posted: number;
  parked: number;
  reversed: number;
  activities: number;
}

/** Every posting set as a round of its activity, by activity then round; reversed sets are shown as reversed. */
export function postingTrail(w: Pick<World, "settlements" | "promotions">): PostingTrail {
  const name = (id: Id) => w.promotions.find((p) => p.id === id)?.name ?? id;
  const sets = w.settlements.filter((s): s is Settlement & { postingSet: PostingSetFields } => s.postingSet !== undefined);
  const rounds = sets
    .map((s): RoundRow => {
      const ps = s.postingSet;
      return {
        setId: s.id, activityId: ps.activityId, activityName: name(ps.activityId), round: roundLabel(ps), status: ps.parkStatus, statusLabel: parkLabel(ps.parkStatus), preRebase: ps.preRebase, gross: ps.totalGross,
        documents: [...ps.lines].sort((a, b) => DOCUMENT_ORDER.indexOf(a.document) - DOCUMENT_ORDER.indexOf(b.document)).map((l) => ({ label: POSTING_LABELS.document[l.document], amount: l.amountGross })),
        at: ps.reversedAt ?? ps.postedAt ?? ps.parkedAt, note: ps.parkStatus === "reversed" ? ps.reversalReason : null
      };
    })
    .sort((a, b) => a.activityId.localeCompare(b.activityId) || a.round.localeCompare(b.round) || a.setId.localeCompare(b.setId));
  const total = (st: ParkStatus) => Math.round(sum(rounds.filter((r) => r.status === st).map((r) => r.gross)) * 100) / 100;
  return { rounds, posted: total("posted"), parked: total("parked"), reversed: total("reversed"), activities: new Set(rounds.map((r) => r.activityId)).size };
}
