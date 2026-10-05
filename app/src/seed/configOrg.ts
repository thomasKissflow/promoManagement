// Configuration seed: organisation, activity types and tax classes (design v2 §3.1, §3.7). Generic defaults only.
import type { ActivityType, LegalEntity, OptionalStep, PostingClass, ProofRule, SalesUnit, TaxClass } from "@/domain/types";

/** One entity by default (demo currency AED, standard VAT 5%); several are allowed. */
export const legalEntities: LegalEntity[] = [
  { id: "le-main", code: "LE-01", name: "Crescent Bay Distribution", country: "AE", currency: "AED", defaultTaxClass: "standard", status: "active" }
];

export const salesUnits: SalesUnit[] = [
  { id: "su-north", code: "SU-N", name: "North", unitType: "region", legalEntityId: "le-main", status: "active" },
  { id: "su-central", code: "SU-C", name: "Central", unitType: "region", legalEntityId: "le-main", status: "active" },
  { id: "su-south", code: "SU-S", name: "South", unitType: "region", legalEntityId: "le-main", status: "active" }
];

/** Tax class × country → rate. Codes are neutral placeholders a customer maps to its own. */
export const taxClasses: TaxClass[] = [
  { id: "tx-ae-standard", classCode: "standard", name: "Standard rate", country: "AE", kind: "standard", ratePct: 5, taxCode: "TX-STD", status: "active" },
  { id: "tx-ae-zero", classCode: "zero", name: "Zero-rated", country: "AE", kind: "zero", ratePct: 0, taxCode: "TX-ZERO", status: "active" },
  { id: "tx-ae-exempt", classCode: "exempt", name: "Exempt", country: "AE", kind: "exempt", ratePct: 0, taxCode: "TX-EXEMPT", status: "active" },
  { id: "tx-ae-out-of-scope", classCode: "out_of_scope", name: "Out of scope", country: "AE", kind: "out_of_scope", ratePct: 0, taxCode: "TX-NONE", status: "active" }
];

type TypeRow = [id: string, code: string, name: string, posting: PostingClass, proof: ProofRule, steps: OptionalStep[], active: boolean, notes?: string];

/** Twelve promotion sub-types with their posting class (§3.7); loyalty and agreement types are handled by agreements. */
const PROMOTION_TYPES: TypeRow[] = [
  ["at-sell-in", "PRM-01", "Sell-in compensation", "discount", "invoice", [], true],
  ["at-sell-out", "PRM-02", "Sell-out compensation", "discount", "sell_out", [], true],
  ["at-liquidation", "PRM-03", "Liquidation support", "discount", "document", [], true],
  ["at-off-shelf", "PRM-04", "Off-shelf displays", "service", "photo", ["readiness", "review"], true],
  ["at-shelf-branding", "PRM-05", "Shelf / category branding", "service", "photo", ["readiness", "review"], true],
  ["at-flyer", "PRM-06", "Flyer promotion", "service", "document", ["review"], true],
  ["at-in-store", "PRM-07", "In-store promotion", "discount", "photo", ["review"], true],
  ["at-seasonal", "PRM-08", "Seasonal festival", "service", "photo", ["readiness", "review"], true],
  ["at-theme-event", "PRM-09", "Customer theme event", "service", "photo", ["review"], true],
  ["at-cross", "PRM-10", "Cross / hybrid promotion", "discount", "document", [], true],
  ["at-loyalty", "PRM-11", "Loyalty", "discount", "document", [], false, "Inactive: handled by agreements"],
  ["at-agreement", "PRM-12", "Agreement", "service", "document", [], false, "Inactive: handled by agreements"]
];

/** The Returns class ships inactive (legacy proof-of-performance data used it). */
const RETURN_TYPES: TypeRow[] = [
  ["at-ret-damage", "RET-01", "Damage", "discount", "document", [], false, "Returns class, inactive"],
  ["at-ret-expiry", "RET-02", "Expiry", "discount", "document", [], false, "Returns class, inactive"],
  ["at-ret-liquidation", "RET-03", "Liquidation banding", "discount", "document", [], false, "Returns class, inactive"]
];

const toType = (activityClass: ActivityType["activityClass"]) => ([id, code, name, postingClass, proofRule, optionalSteps, active, notes]: TypeRow): ActivityType => ({
  id, code, activityClass, name, postingClass, proofRule, optionalSteps, status: active ? "active" : "retired", notes: notes ?? ""
});

export const activityTypes: ActivityType[] = [...PROMOTION_TYPES.map(toType("promotion")), ...RETURN_TYPES.map(toType("returns"))];
