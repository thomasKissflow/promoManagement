// Mechanic identity from its claim rule, never from seed ids: which mechanics need a store photo, a SKU on every line
// or a store with a sell-out target, which one discounts price and which one gives free goods. A mechanic added in the
// console behaves by its rule.
import type { ClaimFormula, Id, Mechanic } from "@/domain/types";

type WithRule = Pick<Mechanic, "claimRule">;

/** Formulas priced per SKU, so every line names one: price-off, free goods, volume rebate and listing fee on the seed. */
export const SKU_FORMULAS: ReadonlySet<ClaimFormula> = new Set<ClaimFormula>(["units_x_unit_rate", "free_units_x_unit_cost", "units_above_threshold_x_rate", "fee_x_sku_stores"]);

/** The claim is proven by a store photo. */
export const isPhotoMechanic = (m: WithRule): boolean => m.claimRule.evidence === "photo";
/** A discount per case sold: its lift is credited through the SKUs it discounts. */
export const isPriceOffMechanic = (m: WithRule): boolean => m.claimRule.formula === "units_x_unit_rate";
/** Every line needs a SKU. */
export const isSkuMechanic = (m: WithRule): boolean => SKU_FORMULAS.has(m.claimRule.formula);
/** Planned per store, each store with a sell-out target (a fee per store-week). */
export const isStoreTargetedMechanic = (m: WithRule): boolean => m.claimRule.formula === "fee_x_store_weeks";
/** Free goods, valued at the SKU's unit cost. */
export const isFreeGoodsMechanic = (m: WithRule): boolean => m.claimRule.formula === "free_units_x_unit_cost";

/** The ids of the mechanics a predicate selects, e.g. mechanicIdsWhere(w.mechanics, isPhotoMechanic). */
export function mechanicIdsWhere(mechanics: readonly Mechanic[], predicate: (m: WithRule) => boolean): ReadonlySet<Id> {
  return new Set(mechanics.filter(predicate).map((m) => m.id));
}
