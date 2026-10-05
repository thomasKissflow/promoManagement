// Bounce predictor (F3, Rules): what would get a submission sent back, checked before submit.
import type { Id, World } from "@/domain/types";
import { n } from "./common";
import { isFreeGoodsMechanic, isSkuMechanic, isStoreTargetedMechanic, mechanicIdsWhere } from "./mechanics";
import type { LevelRouting } from "./routing";
import { hasApproval } from "./stagePredicates";

export type BounceWorld = Pick<World, "promotions" | "promotionLines" | "skus" | "mechanics">;

export type BounceCode =
  | "missing_field"
  | "store_without_target"
  | "spend_outlier"
  | "mechanic_mismatch"
  // the trade-activity checks (rebase design v2 §4, Phase 2)
  | "brand_not_under_principal"
  | "brand_delisted"
  | "chain_without_settlement_account"
  | "missing_principal_reference"
  | "missing_document_reference"
  | "cofunding_missing"
  | "no_directory_match"
  | "segregation_of_duties";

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

  const peersOf = (sameOwner: boolean) => w.promotions.filter((x) => x.id !== p.id && x.partnerId === p.partnerId && (!sameOwner || x.principalId === p.principalId) && hasApproval(x));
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

export type ActivityBounceWorld = BounceWorld & Pick<World, "brands">;

const blank = (v: string | null): boolean => v === null || v.trim() === "";

/**
 * The bounce predictor for a trade activity (design v2 §4, at REQ, PRINCIPAL_RET and FIN_MD): the legacy checks, with
 * the three-party agreement required only when the pre-plan checkpoint runs, plus the new checks: a line brand not under
 * the header principal or delisted; a chain-level scope without the chain's settlement account; the principal reference
 * (unless retroactive); the supporting document reference (unless bulk or retroactive); co-funding missing or outside
 * 0–100; and, from a routing preview, a required level with no directory match or one that segregation of duties
 * emptied, and (when segregation of duties is off) one person at two levels or the initiator approving.
 * A record without trade-activity fields gets the legacy report unchanged.
 */
export function predictActivityBounce(w: ActivityBounceWorld, promotionId: Id, opts: { routing?: { levels: readonly LevelRouting[] } | null } = {}): BounceReport {
  const legacy = predictBounce(w, promotionId);
  const p = w.promotions.find((x) => x.id === promotionId);
  const ta = p?.tradeActivity;
  if (p === undefined || ta === undefined) return legacy;
  const prePlan = ta.principalCheckpoint === "pre_plan" || ta.principalCheckpoint === "both";
  const flags = legacy.flags.filter((f) => prePlan || !(f.code === "missing_field" && f.refs[0] === "proposalAgreedAt"));

  for (const l of w.promotionLines.filter((x) => x.promotionId === p.id)) {
    const skuBrand = l.skuId === null ? undefined : w.skus.find((s) => s.id === l.skuId)?.brandId;
    const brand = w.brands.find((b) => b.id === (l.tradeLine?.brandId ?? skuBrand ?? p.brandId));
    if (brand === undefined) continue;
    if (brand.principalId !== p.principalId) flags.push({ code: "brand_not_under_principal", severity: "blocking", message: `${brand.name} is not a brand of this activity's principal.`, refs: [l.id] });
    if (brand.delisted === true) flags.push({ code: "brand_delisted", severity: "blocking", message: `${brand.name} is delisted and cannot go on a new line.`, refs: [l.id] });
  }
  if (ta.accountLevel === "chain" && blank(ta.settlementAccount)) {
    flags.push({ code: "chain_without_settlement_account", severity: "blocking", message: "This chain has no settlement account: choose a specific account instead.", refs: ["accountLevel"] });
  }
  if (ta.activityOrigin !== "retroactive" && blank(ta.principalReference)) flags.push({ code: "missing_principal_reference", severity: "blocking", message: "Add the principal's reference.", refs: ["principalReference"] });
  if (ta.activityOrigin !== "retroactive" && ta.activityOrigin !== "bulk_import" && blank(ta.supportingDocumentRef)) {
    flags.push({ code: "missing_document_reference", severity: "blocking", message: "Add the supporting document reference.", refs: ["supportingDocumentRef"] });
  }
  if (ta.cofundingPct === null) flags.push({ code: "cofunding_missing", severity: "blocking", message: "Enter the principal's co-funding (0–100%).", refs: ["cofundingPct"] });
  else if (ta.cofundingPct < 0 || ta.cofundingPct > 100) flags.push({ code: "cofunding_missing", severity: "blocking", message: "Co-funding must be between 0 and 100%.", refs: ["cofundingPct"] });

  const levels = opts.routing?.levels ?? [];
  for (const l of levels.filter((x) => x.status === "blocked")) {
    flags.push({ code: l.sodExhausted ? "segregation_of_duties" : "no_directory_match", severity: "blocking", message: l.explanation[l.explanation.length - 1] ?? `Level ${l.level} has no approver.`, refs: [l.stageCode ?? `L${l.level}`] });
  }
  const seen = new Map<Id, number>();
  for (const l of levels.filter((x) => x.status === "assigned")) {
    for (const a of l.approvers) {
      const earlier = seen.get(a.personId);
      if (a.personId === p.ownerId) flags.push({ code: "segregation_of_duties", severity: "advisory", message: `${a.name} is the initiator and approves at level ${l.level} (segregation of duties is off).`, refs: [l.stageCode ?? `L${l.level}`] });
      else if (earlier !== undefined) flags.push({ code: "segregation_of_duties", severity: "advisory", message: `${a.name} approves at levels ${earlier} and ${l.level} (segregation of duties is off).`, refs: [l.stageCode ?? `L${l.level}`] });
      else seen.set(a.personId, l.level);
    }
  }
  return { flags, storesWithoutTargets: legacy.storesWithoutTargets, willBounce: flags.some((f) => f.severity === "blocking") };
}
