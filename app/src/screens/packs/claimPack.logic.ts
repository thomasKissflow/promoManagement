// The claim pack to a brand owner (Act 4): on the new spine its live figure is the sum of the activities' posted rounds
// (posting sets Posted in the Simulated ERP, D54, T3.2-10: Summer Chill 22,800 + 421,400 = 444,200 after Act 3), with
// spend by mechanic and evidence over what posted; sell-out uplift from the uplift engine; the Principal Reporter's
// narrative as a stored record.
import { capturedInWindow, isPhotoMechanic, isVerified, postedRoundFigures, reviewablePromotionIds, upliftReview, type PostedRoundFigures } from "@/domain/engines";
import type { AiOutput, ClaimPack, Dispute, Evidence, PaymentConfirmation, Promotion, World } from "@/domain/types";
import { formatAed, formatPct } from "@/lib/format";
import type { SummaryScope } from "@/services/contracts";
import { OPEN_DISPUTE } from "../claims/desk.logic";

export const PACK_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "categories", "settlements",
  "claimPacks", "paymentConfirmations", "principals", "aiOutputs", "stores", "people", "disputes", "agentPolicies", "agentRuns"
] as const;
export type PackSlice = Pick<World, (typeof PACK_KEYS)[number]>;

export const PACK_STATUS_LABEL: Record<ClaimPack["status"], string> = { draft: "Draft", submitted: "Awaiting confirmation", confirmed: "Confirmed", disputed: "Disputed", paid: "Paid", withdrawn: "Withdrawn" };

/**
 * A pack still in play (2B services, "one live claim pack per promotion"): a promotion sits in at most one draft,
 * submitted or disputed pack, and a second draft for it is refused. A disputed pack stays live until its dispute is
 * settled (it then returns to submitted).
 */
export const LIVE_PACK_STATUSES: ReadonlySet<ClaimPack["status"]> = new Set<ClaimPack["status"]>(["draft", "submitted", "disputed"]);

/** The promotion's one live pack, or null. */
export function livePackFor(w: Pick<World, "claimPacks">, promotionId: string): ClaimPack | null {
  return w.claimPacks.find((p) => LIVE_PACK_STATUSES.has(p.status) && p.promotionIds.includes(promotionId)) ?? null;
}

export interface PackView {
  pack: ClaimPack;
  principalName: string;
  promotions: Promotion[];
  /** Computed now from the posted rounds; fixed on the pack at submission. */
  live: PostedRoundFigures;
  amount: number;
  amountIsLive: boolean;
  byMechanic: Array<{ mechanicId: string; name: string; amount: number }>;
  /** Stores proven by a verified photo on the pack's promotions, with the photos. */
  evidence: { verified: number; total: number; photos: Array<{ evidence: Evidence; storeName: string }> };
  uplift: Array<{ promotionId: string; name: string; upliftPct: number; netIncrementalUnits: number; baselineUnits: number }>;
  narrative: AiOutput | null;
  payment: PaymentConfirmation | null;
  /** Open disputes on the pack's activities' deduction lines: the pack amount only counts posted rounds. */
  openLineDisputes: Dispute[];
  packDisputes: Dispute[];
  /** The brand owner's dispute on the pack still open, if any (the Claims Analyst resolves it here). */
  openPackDispute: Dispute | null;
  /**
   * Taken off the pack by settled disputes: on a claim-pack dispute the distributor is the claimant, so "accepted" is
   * upheld (the brand owner pays it) and "written off" (or "recovered") is conceded, off what the brand owner owes.
   */
  conceded: number;
  /** What the brand owner confirms and pays: the amount fixed at submission, less what was conceded. */
  amountDue: number;
  submit: { allowed: boolean; reason: string | null };
  minCoverage: number;
  /** The dispute policy's reply window, for a brand owner who disputes part of the pack. */
  slaDays: number;
}

export function packView(w: PackSlice, id: string, asOf: string): PackView | null {
  const pack = w.claimPacks.find((p) => p.id === id);
  if (pack === undefined) return null;
  const minCoverage = w.agentPolicies.find((p) => p.agent === "principal_reporter")?.values.minEvidenceCoverage ?? 0.9;
  const live = postedRoundFigures(w, id, minCoverage);
  const promotions = w.promotions.filter((p) => pack.promotionIds.includes(p.id));
  // Verified = the gate's rule: a photo that passes every check, inside the promotion window (2C evidenceGate.verifiedStoreIds).
  const verified = promotions.flatMap((p) => w.evidence.filter((e) => e.promotionId === p.id && capturedInWindow(e.capturedAt, p) && isVerified(e)));
  const provenStores = new Set(verified.map((e) => `${e.promotionId}|${e.storeId}`));
  const photoMechanicIds = new Set(w.mechanics.filter(isPhotoMechanic).map((m) => m.id));
  const photoScope = promotions.flatMap((p) => [...new Set(w.promotionLines.filter((l) => l.promotionId === p.id && l.storeId !== null && photoMechanicIds.has(l.mechanicId)).map((l) => `${p.id}|${l.storeId}`))]);
  const reviewable = new Set(reviewablePromotionIds(w, asOf));
  const lineIds = new Set(w.claimLines.filter((l) => l.promotionId !== null && pack.promotionIds.includes(l.promotionId)).map((l) => l.id));
  const draft = pack.status === "draft";
  const packDisputes = w.disputes.filter((d) => d.claimPackId === id);
  const conceded = packDisputes.reduce((a, d) => a + (d.outcome === null ? 0 : d.outcome.writtenOff + d.outcome.recovered), 0);
  const amount = pack.amount ?? live.amount;
  const reason = !draft ? null : live.amount <= 0 ? "Nothing is posted on these activities yet." : !live.meetsCoveragePolicy ? `Evidence covers ${Math.round(live.evidenceCoverage * 100)}% of the posted spend; the policy needs ${Math.round(minCoverage * 100)}%.` : null;
  return {
    pack,
    principalName: w.principals.find((p) => p.id === pack.principalId)?.name ?? pack.principalId,
    promotions,
    live,
    amount,
    amountIsLive: pack.amount === null,
    byMechanic: live.byMechanic.map((m) => ({ ...m, name: w.mechanics.find((x) => x.id === m.mechanicId)?.name ?? m.mechanicId })),
    evidence: {
      verified: photoScope.filter((k) => provenStores.has(k)).length,
      total: photoScope.length,
      photos: verified.sort((a, b) => a.storeId.localeCompare(b.storeId)).map((e) => ({ evidence: e, storeName: w.stores.find((s) => s.id === e.storeId)?.name ?? e.storeId }))
    },
    uplift: promotions.filter((p) => reviewable.has(p.id)).map((p) => {
      const r = upliftReview(w, p.id);
      return { promotionId: p.id, name: p.name, upliftPct: r.upliftPct, netIncrementalUnits: r.netIncrementalUnits, baselineUnits: r.baselineUnits };
    }),
    narrative: w.aiOutputs.find((o) => o.id === pack.narrativeId) ?? null,
    payment: w.paymentConfirmations.find((p) => p.claimPackId === id) ?? null,
    openLineDisputes: w.disputes.filter((d) => d.claimLineId !== null && lineIds.has(d.claimLineId) && OPEN_DISPUTE.has(d.status)),
    packDisputes,
    openPackDispute: packDisputes.find((d) => OPEN_DISPUTE.has(d.status)) ?? null,
    conceded: toFils(conceded),
    amountDue: toFils(amount - conceded),
    submit: { allowed: draft && reason === null, reason },
    minCoverage,
    slaDays: w.policies[0]?.disputeSlaDays ?? 10
  };
}

export interface PackRow {
  pack: ClaimPack;
  principalName: string;
  promotionNames: string[];
  amount: number;
  amountIsLive: boolean;
  evidenceCoverage: number;
}

/** A brand owner sees only their own packs, and never a draft or a withdrawn one. */
export const visibleToPrincipal = (p: ClaimPack, principalId: string) => p.principalId === principalId && p.status !== "draft" && p.status !== "withdrawn";

/** Packs for a list, in the session scope: every pack for the Claims Analyst; a brand owner's own, never drafts. */
export function packRows(w: PackSlice, scope: SummaryScope): PackRow[] {
  const order: Record<ClaimPack["status"], number> = { submitted: 0, disputed: 1, draft: 2, confirmed: 3, paid: 4, withdrawn: 5 };
  return w.claimPacks
    .filter((p) => scope.principalId === undefined || visibleToPrincipal(p, scope.principalId))
    .sort((a, b) => order[a.status] - order[b.status] || b.draftedAt.localeCompare(a.draftedAt))
    .map((p) => {
      const f = postedRoundFigures(w, p.id);
      return { pack: p, principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId, promotionNames: w.promotions.filter((x) => p.promotionIds.includes(x.id)).map((x) => x.name), amount: p.amount ?? f.amount, amountIsLive: p.amount === null, evidenceCoverage: f.evidenceCoverage };
    });
}

const toFils = (x: number) => Math.round(x * 100) / 100;

export interface PackResolveProposal {
  /** The brand owner pays it after all ("accepted" on the dispute). */
  upheld: number;
  /** Taken off the pack ("written off" on the dispute). */
  conceded: number;
  basis: string;
}

/**
 * What the evidence supports for the brand owner's open dispute on the pack (rules, computed now): for missing evidence,
 * the share of the pack's posted spend without proof is conceded (at most the disputed amount) and the rest upheld;
 * for any other reason the pack amount stands, because it is the posted spend fixed at submission.
 */
export function packResolveProposal(v: PackView): PackResolveProposal | null {
  const d = v.openPackDispute;
  if (d === null) return null;
  if (d.reason === "missing_evidence") {
    const conceded = toFils(Math.min(d.amount, Math.max(0, v.amount * (1 - v.live.evidenceCoverage))));
    const coverage = `Evidence covers ${formatPct(v.live.evidenceCoverage)} of the posted spend now`;
    return {
      upheld: toFils(d.amount - conceded),
      conceded,
      basis: conceded === 0 ? `${coverage}, so the disputed ${formatAed(d.amount, { fils: true })} is upheld.` : `${coverage}, so the ${formatAed(conceded, { fils: true })} without proof is conceded and the rest upheld.`
    };
  }
  return { upheld: d.amount, conceded: 0, basis: "The pack amount is the posted spend fixed at submission; nothing on record changes it." };
}

/**
 * The Principal Reporter's narrative when the model is not used (Phase 7 writes it live): an illustrative text written by code from the
 * computed pack figures, shown in an AI preview card that says so. Never stored, never presented as model output.
 */
export function illustrativeNarrative(v: PackView): string {
  const names = v.promotions.map((p) => p.name).join(" and ");
  const mechanics = v.byMechanic.map((m) => m.name.toLowerCase());
  const across = mechanics.length === 0 ? "" : ` across ${mechanics.length === 1 ? mechanics[0] : `${mechanics.slice(0, -1).join(", ")} and ${mechanics[mechanics.length - 1]}`}`;
  const photos = v.evidence.total > 0 ? ` Shelf photos prove ${v.evidence.verified} of ${v.evidence.total} stores.` : "";
  const uplift = v.uplift[0] === undefined ? "" : ` Sell-out rose ${formatPct(v.uplift[0].upliftPct, 1)} over the seasonal baseline.`;
  return `${names}: ${formatAed(v.amount)} ${v.amountIsLive ? "posted so far" : "claimed"}${across}. Evidence covers ${formatPct(v.live.evidenceCoverage)} of the posted spend.${photos}${uplift}`;
}
