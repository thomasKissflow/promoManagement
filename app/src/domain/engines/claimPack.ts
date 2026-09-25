// Claim pack figures (upstream claim to the principal, G4 rules half): the live amount of a draft pack, spend by
// mechanic and the evidence behind the settled spend. The amount is fixed on the pack at submission.
import type { Id, World } from "@/domain/types";
import { round, sum } from "./common";
import { matchClaimLine, type MatchWorld } from "./matching";

export type ClaimPackWorld = MatchWorld & Pick<World, "claimPacks" | "settlements">;

export interface ClaimPackFigures {
  claimPackId: Id;
  /** Settled (not reversed) on the pack's promotions' claim lines whose period overlaps the pack period. */
  amount: number;
  byMechanic: Array<{ mechanicId: Id; amount: number }>;
  /** Settled amount backed by proof ÷ settled amount (1 when nothing is settled yet). */
  evidenceCoverage: number;
  /** The Principal Reporter's policy: coverage at or above minEvidenceCoverage. */
  meetsCoveragePolicy: boolean;
  settlementIds: Id[];
}

export function claimPackFigures(w: ClaimPackWorld, claimPackId: Id, minEvidenceCoverage = 0.9): ClaimPackFigures {
  const pack = w.claimPacks.find((p) => p.id === claimPackId);
  if (pack === undefined) throw new Error(`claim pack ${claimPackId} not found`);
  const lines = w.claimLines.filter((l) => l.promotionId !== null && pack.promotionIds.includes(l.promotionId) && l.periodStart <= pack.periodEnd && l.periodEnd >= pack.periodStart);
  const live = w.settlements.filter((s) => s.status !== "reversed");
  const settledOn = (lineId: Id) => sum(live.flatMap((s) => s.allocations).filter((a) => a.lineId === lineId).map((a) => a.amount));
  const settled = lines.map((l) => ({ line: l, amount: settledOn(l.id) })).filter((x) => x.amount > 0);
  const amount = sum(settled.map((x) => x.amount));
  const covered = sum(settled.map((x) => Math.min(x.amount, matchClaimLine(w, x.line.id).gate.provenAmount)));
  const byMech = new Map<Id, number>();
  for (const x of settled) byMech.set(x.line.mechanicId, (byMech.get(x.line.mechanicId) ?? 0) + x.amount);
  const lineIds = new Set(settled.map((x) => x.line.id));
  const evidenceCoverage = amount > 0 ? round(covered / amount, 4) : 1;
  return {
    claimPackId,
    amount,
    byMechanic: [...byMech.entries()].map(([mechanicId, v]) => ({ mechanicId, amount: v })),
    evidenceCoverage,
    meetsCoveragePolicy: evidenceCoverage >= minEvidenceCoverage,
    settlementIds: live.filter((s) => s.allocations.some((a) => lineIds.has(a.lineId))).map((s) => s.id)
  };
}
