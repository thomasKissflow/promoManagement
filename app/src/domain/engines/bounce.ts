// Bounce predictor (F3, Rules): what would get a submission sent back, checked before submit.
import type { Id, World } from "@/domain/types";
import { n } from "./common";
import { isFreeGoodsMechanic, isSkuMechanic, isStoreTargetedMechanic, mechanicIdsWhere } from "./mechanics";

export type BounceWorld = Pick<World, "promotions" | "promotionLines" | "skus" | "mechanics">;

export type BounceCode = "missing_field" | "store_without_target" | "spend_outlier" | "mechanic_mismatch";

export interface BounceFlag {
  code: BounceCode;
  /** Blocking flags would get the plan sent back; advisory flags are worth a note. */
  severity: "blocking" | "advisory";
  message: string;
  /** The field, store, line or peer promotions the flag is about. */
  refs: Id[];
}

export interface BounceReport {
  flags: BounceFlag[];
  storesWithoutTargets: Id[];
  /** True when any flag is blocking. */
  willBounce: boolean;
}

/** A plan above 2× (or below a quarter of) the peer median is an outlier. */
export const OUTLIER_HIGH = 2;
export const OUTLIER_LOW = 0.25;
/** The spend check needs at least this many decided peers (same brand owner × partner, else the partner). */
export const MIN_PEERS = 3;

const REQUIRED: Array<{ field: "objective" | "successMetric" | "partnerCommitment" | "proposalAgreedAt"; label: string; severity: BounceFlag["severity"] }> = [
  { field: "objective", label: "objective", severity: "blocking" },
  { field: "successMetric", label: "success metric", severity: "blocking" },
  { field: "proposalAgreedAt", label: "three-party agreement", severity: "blocking" },
  { field: "partnerCommitment", label: "retail partner's commitment (slots or quantities)", severity: "advisory" }
];

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length === 0 ? 0 : s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function predictBounce(w: BounceWorld, promotionId: Id): BounceReport {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const flags: BounceFlag[] = [];
  // Mechanics that need a SKU on every line, store-level mechanics that need a store and a sell-out target, and free goods: by claim rule.
  const skuMechanics = mechanicIdsWhere(w.mechanics, isSkuMechanic);
  const targeted = mechanicIdsWhere(w.mechanics, isStoreTargetedMechanic);
  const freeGoods = mechanicIdsWhere(w.mechanics, isFreeGoodsMechanic);

  for (const r of REQUIRED) {
    const v = p[r.field];
    if (v === null || (typeof v === "string" && v.trim() === "")) flags.push({ code: "missing_field", severity: r.severity, message: `Add the ${r.label}.`, refs: [r.field] });
  }
  if (lines.length === 0) flags.push({ code: "missing_field", severity: "blocking", message: "Add at least one line.", refs: ["lines"] });
  if (p.storeIds.length === 0) flags.push({ code: "missing_field", severity: "blocking", message: "Choose the stores in scope.", refs: ["storeIds"] });

  const storesWithoutTargets = [...new Set(lines.filter((l) => targeted.has(l.mechanicId) && l.storeId !== null && l.targetQty === null).map((l) => l.storeId as Id))];
  for (const s of storesWithoutTargets) flags.push({ code: "store_without_target", severity: "blocking", message: "This store has no sell-out target.", refs: [s] });

  const peersOf = (sameOwner: boolean) => w.promotions.filter((x) => x.id !== p.id && x.partnerId === p.partnerId && (!sameOwner || x.principalId === p.principalId) && (x.status === "approved" || x.status === "closed"));
  const peers = peersOf(true).length >= MIN_PEERS ? peersOf(true) : peersOf(false);
  if (peers.length >= MIN_PEERS) {
    const med = median(peers.map((x) => x.plannedSpend));
    if (p.plannedSpend > OUTLIER_HIGH * med || p.plannedSpend < OUTLIER_LOW * med) flags.push({ code: "spend_outlier", severity: "advisory", message: `Planned spend is far from the AED ${n(med)} median of similar promotions.`, refs: peers.map((x) => x.id) });
  }

  for (const l of lines) {
    const sku = l.skuId === null ? undefined : w.skus.find((s) => s.id === l.skuId);
    if (skuMechanics.has(l.mechanicId) && sku === undefined) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "This mechanic needs a SKU on the line.", refs: [l.id] });
    if (sku !== undefined && sku.brandId !== p.brandId) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "The SKU belongs to another brand.", refs: [l.id] });
    if (freeGoods.has(l.mechanicId) && sku !== undefined && l.unitRate !== sku.unitCost) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "Free goods must be valued at the SKU's unit cost.", refs: [l.id] });
    if (targeted.has(l.mechanicId) && l.storeId === null) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "Display support is planned per store.", refs: [l.id] });
    if (l.storeId !== null && !p.storeIds.includes(l.storeId)) flags.push({ code: "mechanic_mismatch", severity: "blocking", message: "The line's store is outside the promotion's scope.", refs: [l.id] });
  }
  return { flags, storesWithoutTargets, willBounce: flags.some((f) => f.severity === "blocking") };
}
