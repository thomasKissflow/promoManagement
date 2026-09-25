// The brand owner's overview, "what my support bought" (Act 4): its envelopes from the principal's side (granted,
// committed, claimed from it, paid), evidence coverage and returns by mechanic from the 2C engines, and the packs
// awaiting its confirmation.
import { capturedInWindow, envelopePosition, evidenceCoverage, isVerified, reviewablePromotionIds } from "@/domain/engines";
import type { Evidence, World } from "@/domain/types";
import type { EnvelopeFigures } from "@/ui/signature/geometry";
import { PACK_KEYS, packRows, type PackRow } from "../packs/claimPack.logic";
import { mechanicReturns, type MechanicReturnRow } from "../shared/returns.logic";

export const OVERVIEW_KEYS = [...PACK_KEYS, "supportEnvelopes"] as const;
export type OverviewSlice = Pick<World, (typeof OVERVIEW_KEYS)[number]>;

const CLAIMED: ReadonlySet<string> = new Set(["submitted", "confirmed", "disputed", "paid"]);

export interface OverviewView {
  principalName: string;
  envelopes: Array<{ id: string; name: string; figures: EnvelopeFigures }>;
  granted: number;
  committed: number;
  claimedFromYou: number;
  paid: number;
  evidenceShare: number;
  evidenceHeld: number;
  returns: MechanicReturnRow[];
  mosaic: Array<{ evidence: Evidence; storeName: string; promotionName: string }>;
  awaiting: PackRow[];
}

export function overviewView(w: OverviewSlice, asOf: string, principalId: string): OverviewView {
  const mine = w.promotions.filter((p) => p.principalId === principalId);
  const packs = w.claimPacks.filter((p) => p.principalId === principalId && CLAIMED.has(p.status));
  // Packs are attributed to the envelope of their first promotion (the principal's packs are per promotion).
  const envelopeOf = (promotionId: string | undefined) => mine.find((p) => p.id === promotionId)?.envelopeId;
  const envelopes = w.supportEnvelopes
    .filter((e) => e.principalId === principalId)
    .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
    .map((e) => {
      const pos = envelopePosition(e, w);
      const onIt = packs.filter((p) => envelopeOf(p.promotionIds[0]) === e.id);
      const claimed = onIt.reduce((a, p) => a + (p.amount ?? 0), 0);
      const paid = w.paymentConfirmations.filter((x) => onIt.some((p) => p.id === x.claimPackId)).reduce((a, x) => a + x.amount, 0);
      return { id: e.id, name: e.name, figures: { cap: pos.cap, committed: pos.committed, claimed, settled: paid } };
    });
  const coverage = evidenceCoverage({ ...w, claims: w.claims.filter((c) => c.principalId === principalId) });
  const promoById = new Map(mine.map((p) => [p.id, p]));
  const reviewable = new Set(reviewablePromotionIds(w, asOf));
  return {
    principalName: w.principals.find((p) => p.id === principalId)?.name ?? principalId,
    envelopes,
    granted: envelopes.reduce((a, e) => a + e.figures.cap, 0),
    committed: envelopes.reduce((a, e) => a + e.figures.committed, 0),
    claimedFromYou: envelopes.reduce((a, e) => a + e.figures.claimed, 0),
    paid: envelopes.reduce((a, e) => a + e.figures.settled, 0),
    evidenceShare: coverage.share,
    evidenceHeld: coverage.held,
    returns: mechanicReturns(w, mine.filter((p) => reviewable.has(p.id)).map((p) => p.id)),
    // Verified = the gate's rule: a photo that passes every check, inside the promotion window (2C evidenceGate.verifiedStoreIds).
    mosaic: w.evidence
      .filter((e) => {
        const p = promoById.get(e.promotionId);
        return p !== undefined && capturedInWindow(e.capturedAt, p) && isVerified(e);
      })
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))
      .slice(0, 6)
      .map((e) => ({ evidence: e, storeName: w.stores.find((s) => s.id === e.storeId)?.name ?? e.storeId, promotionName: promoById.get(e.promotionId)?.name ?? e.promotionId })),
    awaiting: packRows(w, { principalId }).filter((r) => r.pack.status === "submitted")
  };
}
