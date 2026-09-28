// Trade Marketing's mechanics master (extra): every mechanic, its claim rule, where it is used, and its measured
// return where the returns logic can compute one (2C uplift engine, only from reviewable, ended promotions).
import { reviewablePromotionIds } from "@/domain/engines";
import type { ClaimCalcRule, Mechanic, World } from "@/domain/types";
import { mechanicReturns, type MechanicReturnRow } from "../shared/returns.logic";

export const MECHANICS_KEYS = ["mechanics", "promotions", "promotionLines", "sellOut", "skus", "categories"] as const;
export type MechanicsSlice = Pick<World, (typeof MECHANICS_KEYS)[number]>;

export const EVIDENCE_LABEL: Record<ClaimCalcRule["evidence"], string> = {
  photo: "Shelf photo",
  sell_out: "Sell-out data",
  erp_invoice: "ERP invoice",
  document: "Document"
};

export interface MechanicRow {
  mechanic: Mechanic;
  rule: string;
  qtyUnit: string;
  evidenceLabel: string;
  /** Every promotion (any status) whose lines use this mechanic. */
  usedIn: number;
  /** From the returns logic, over every reviewable (ended, baselined) promotion; null until one exists. */
  casesPerThousand: number | null;
  roi: number | null;
}

export function mechanicRows(w: MechanicsSlice, asOf: string): MechanicRow[] {
  const reviewable = reviewablePromotionIds(w, asOf);
  const returns: MechanicReturnRow[] = mechanicReturns(w, reviewable);
  const returnFor = (id: string) => returns.find((r) => r.mechanicId === id) ?? null;
  return [...w.mechanics]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((m) => {
      const r = returnFor(m.id);
      return {
        mechanic: m,
        rule: m.claimRule.description,
        qtyUnit: m.claimRule.qtyUnit,
        evidenceLabel: EVIDENCE_LABEL[m.claimRule.evidence],
        usedIn: w.promotions.filter((p) => p.mechanicIds.includes(m.id)).length,
        casesPerThousand: r?.casesPerThousand ?? null,
        roi: r?.roi ?? null
      };
    });
}
