// Master data: brand owners, catalogue, mechanics, calendar, authority and policies. Fictional names only (D13).
import type { AgentPolicy, AiSettings, AuthorityRule, Brand, Category, Mechanic, Policy, Principal, SeasonalWindow, Sku } from "@/domain/types";
import { at } from "./constants";

export const categories: Category[] = [
  { id: "cat-beverages", name: "Beverages", parentId: null },
  { id: "cat-snacks", name: "Snacks", parentId: null },
  { id: "cat-personal-care", name: "Personal care", parentId: null },
  { id: "cat-juices", name: "Juices", parentId: "cat-beverages" },
  { id: "cat-water", name: "Water", parentId: "cat-beverages" },
  { id: "cat-crisps", name: "Crisps", parentId: "cat-snacks" },
  { id: "cat-bars", name: "Snack bars", parentId: "cat-snacks" },
  { id: "cat-hair", name: "Hair care", parentId: "cat-personal-care" },
  { id: "cat-body", name: "Body care", parentId: "cat-personal-care" }
];

export const principals: Principal[] = [
  // Rebase defaults (§3.7): workspace on, tax applicable, post-approval checkpoint. Halden is the one Foreign principal,
  // with a fund account, so the fund-draw posting rule has a case; the others are Local with no fund account.
  {
    id: "pr-halden", name: "Halden Beverages", market: "UAE", contactId: "ps-daniel", reportingExpectation: "Claim pack per promotion with store photo evidence",
    originCountry: "GB", workspaceAccess: true, supplierAccount: "SUP-1001", fundAccount: "FND-1001", taxApplicable: true, checkpoint: "post_approval", claimPackCadence: "both"
  },
  {
    id: "pr-orchardline", name: "Orchardline Snacks", market: "UAE", contactId: "ps-claire", reportingExpectation: "Monthly claim pack with sell-out uplift",
    originCountry: "AE", workspaceAccess: true, supplierAccount: "SUP-1002", fundAccount: null, taxApplicable: true, checkpoint: "post_approval", claimPackCadence: "monthly"
  },
  {
    id: "pr-verdalia", name: "Verdalia Personal Care", market: "UAE", contactId: "ps-lina", reportingExpectation: "Claim pack per promotion",
    originCountry: "AE", workspaceAccess: true, supplierAccount: "SUP-1003", fundAccount: null, taxApplicable: true, checkpoint: "post_approval", claimPackCadence: "per_activity"
  }
];

export const brands: Brand[] = [
  { id: "br-halden-chill", name: "Halden Chill", principalId: "pr-halden", categoryId: "cat-juices", taxClass: "standard" },
  { id: "br-halden-spring", name: "Halden Spring", principalId: "pr-halden", categoryId: "cat-water", taxClass: "standard" },
  { id: "br-orchard-crisps", name: "Orchardline Crisps", principalId: "pr-orchardline", categoryId: "cat-crisps", taxClass: "standard" },
  { id: "br-orchard-bars", name: "Orchardline Bars", principalId: "pr-orchardline", categoryId: "cat-bars", taxClass: "standard" },
  { id: "br-verdalia-botanics", name: "Verdalia Botanics", principalId: "pr-verdalia", categoryId: "cat-hair", taxClass: "standard" },
  { id: "br-verdalia-pure", name: "Verdalia Pure", principalId: "pr-verdalia", categoryId: "cat-body", taxClass: "standard" }
];

type SkuRow = [id: string, code: string, name: string, brandId: string, categoryId: string, unitsPerCase: number, listPrice: number, unitCost: number];
const SKU_ROWS: SkuRow[] = [
  ["sku-hc-or15", "HC-OR-15", "Halden Chill Orange 1.5L", "br-halden-chill", "cat-juices", 6, 46.8, 31.2],
  ["sku-hc-lm15", "HC-LM-15", "Halden Chill Lemon Mint 1.5L", "br-halden-chill", "cat-juices", 6, 40.2, 26.8],
  ["sku-hc-ap15", "HC-AP-15", "Halden Chill Apple 1.5L", "br-halden-chill", "cat-juices", 6, 53.4, 35.6],
  ["sku-hc-or1", "HC-OR-1", "Halden Chill Orange 1L", "br-halden-chill", "cat-juices", 12, 62.4, 41.6],
  ["sku-hc-mg1", "HC-MG-1", "Halden Chill Mango 1L", "br-halden-chill", "cat-juices", 12, 60, 40],
  ["sku-hs-500", "HS-500-12", "Halden Spring Water 500ml ×12", "br-halden-spring", "cat-water", 4, 38, 24],
  ["sku-hs-15", "HS-15-6", "Halden Spring Water 1.5L ×6", "br-halden-spring", "cat-water", 4, 32, 20],
  ["sku-hs-sp330", "HS-SP-330", "Halden Spring Sparkling 330ml ×24", "br-halden-spring", "cat-water", 1, 44, 28],
  ["sku-oc-ss150", "OC-SS-150", "Orchardline Crisps Sea Salt 150g", "br-orchard-crisps", "cat-crisps", 12, 21.6, 13.2],
  ["sku-oc-cl150", "OC-CL-150", "Orchardline Crisps Chilli Lime 150g", "br-orchard-crisps", "cat-crisps", 12, 21.6, 13.2],
  ["sku-oc-co150", "OC-CO-150", "Orchardline Crisps Cheese & Onion 150g", "br-orchard-crisps", "cat-crisps", 12, 21.6, 13.2],
  ["sku-oc-ss45", "OC-SS-45", "Orchardline Crisps Sea Salt 45g", "br-orchard-crisps", "cat-crisps", 48, 43.2, 26.4],
  ["sku-ob-oh", "OB-OH-24", "Orchardline Bars Oat & Honey", "br-orchard-bars", "cat-bars", 24, 60, 38],
  ["sku-ob-da", "OB-DA-24", "Orchardline Bars Date & Almond", "br-orchard-bars", "cat-bars", 24, 64.8, 41],
  ["sku-ob-cc", "OB-CC-24", "Orchardline Bars Cocoa Crunch", "br-orchard-bars", "cat-bars", 24, 60, 38],
  ["sku-ob-pp", "OB-PP-24", "Orchardline Bars Protein Peanut", "br-orchard-bars", "cat-bars", 24, 86.4, 55],
  ["sku-vb-ash", "VB-ASH-400", "Verdalia Botanics Argan Shampoo 400ml", "br-verdalia-botanics", "cat-hair", 12, 190.8, 118],
  ["sku-vb-aco", "VB-ACO-400", "Verdalia Botanics Argan Conditioner 400ml", "br-verdalia-botanics", "cat-hair", 12, 190.8, 118],
  ["sku-vb-rsh", "VB-RSH-400", "Verdalia Botanics Rosemary Shampoo 400ml", "br-verdalia-botanics", "cat-hair", 12, 178.8, 110],
  ["sku-vb-oil", "VB-OIL-200", "Verdalia Botanics Hair Oil 200ml", "br-verdalia-botanics", "cat-hair", 24, 285.6, 176],
  ["sku-vp-oud", "VP-OUD-500", "Verdalia Pure Oud Body Wash 500ml", "br-verdalia-pure", "cat-body", 12, 142.8, 88],
  ["sku-vp-alo", "VP-ALO-500", "Verdalia Pure Aloe Body Wash 500ml", "br-verdalia-pure", "cat-body", 12, 130.8, 80],
  ["sku-vp-olv", "VP-OLV-125", "Verdalia Pure Olive Soap 125g", "br-verdalia-pure", "cat-body", 72, 172.8, 104],
  ["sku-vp-hw", "VP-HW-250", "Verdalia Pure Hand Wash 250ml", "br-verdalia-pure", "cat-body", 24, 115.2, 70]
];

export const skus: Sku[] = SKU_ROWS.map(([id, code, name, brandId, categoryId, unitsPerCase, listPrice, unitCost], i) => ({
  id,
  code,
  barcode: `62900042${String(1000 + i * 37).padStart(5, "0")}`,
  name,
  brandId,
  categoryId,
  uom: "case",
  unitsPerCase,
  listPrice,
  unitCost
}));

export const mechanics: Mechanic[] = [
  { id: "mech-price-off", name: "Price-off", shortName: "Price-off", claimRule: { formula: "units_x_unit_rate", description: "Cases sold in the claim period × agreed discount per case", qtyUnit: "cases", tolerancePct: 0.02, evidence: "sell_out" } },
  { id: "mech-foc", name: "Free goods (FOC)", shortName: "Free goods", claimRule: { formula: "free_units_x_unit_cost", description: "Free cases given × unit cost per case", qtyUnit: "free cases", tolerancePct: 0.02, evidence: "erp_invoice" } },
  { id: "mech-qps", name: "Volume rebate (QPS)", shortName: "Volume rebate", claimRule: { formula: "units_above_threshold_x_rate", description: "Cases bought above the agreed threshold × rebate per case", qtyUnit: "cases", tolerancePct: 0.02, evidence: "erp_invoice" } },
  { id: "mech-display", name: "Display support", shortName: "Display", claimRule: { formula: "fee_x_store_weeks", description: "Display fee per store-week × verified stores × weeks", qtyUnit: "store-weeks", tolerancePct: 0, evidence: "photo" } },
  { id: "mech-listing", name: "Listing fee", shortName: "Listing", claimRule: { formula: "fee_x_sku_stores", description: "Fixed fee per SKU per store listed", qtyUnit: "SKU-stores", tolerancePct: 0, evidence: "photo" } },
  { id: "mech-flyer", name: "Flyer / leaflet", shortName: "Flyer", claimRule: { formula: "fixed_fee", description: "Fixed fee per flyer insertion", qtyUnit: "insertions", tolerancePct: 0, evidence: "document" } },
  { id: "mech-sampling", name: "Sampling", shortName: "Sampling", claimRule: { formula: "sessions_x_cost", description: "Sampling sessions held × cost per session", qtyUnit: "sessions", tolerancePct: 0.05, evidence: "photo" } },
  { id: "mech-loyalty", name: "Loyalty co-op", shortName: "Loyalty", claimRule: { formula: "spend_x_coop_rate", description: "Loyalty member spend on promoted SKUs × co-op rate", qtyUnit: "AED of member spend", tolerancePct: 0.03, evidence: "document" } }
];

type WindowRow = [id: string, name: string, kind: SeasonalWindow["kind"], start: string, end: string, approximate: boolean];
const WINDOW_ROWS: WindowRow[] = [
  ["sw-bts-2025", "Back to school 2025", "school", "2025-08-18", "2025-09-14", false],
  ["sw-national-day-2025", "UAE National Day 2025", "national", "2025-12-02", "2025-12-03", false],
  ["sw-festival-2025", "Winter shopping festival 2025", "retail", "2025-12-15", "2026-01-29", true],
  ["sw-ramadan-2026", "Ramadan 2026", "religious", "2026-02-18", "2026-03-19", true],
  ["sw-eid-fitr-2026", "Eid al-Fitr 2026", "religious", "2026-03-20", "2026-03-22", true],
  ["sw-eid-adha-2026", "Eid al-Adha 2026", "religious", "2026-05-26", "2026-05-29", true],
  ["sw-summer-2026", "Summer 2026", "season", "2026-07-01", "2026-08-31", false],
  ["sw-bts-2026", "Back to school 2026", "school", "2026-08-17", "2026-09-13", false],
  ["sw-national-day-2026", "UAE National Day 2026", "national", "2026-12-02", "2026-12-03", false],
  ["sw-festival-2026", "Winter shopping festival 2026", "retail", "2026-12-15", "2027-01-29", true],
  ["sw-ramadan-2027", "Ramadan 2027 (approx.)", "religious", "2027-02-08", "2027-03-09", true],
  ["sw-eid-fitr-2027", "Eid al-Fitr 2027 (approx.)", "religious", "2027-03-10", "2027-03-12", true],
  ["sw-summer-2027", "Summer 2027", "season", "2027-07-01", "2027-08-31", false],
  ["sw-bts-2027", "Back to school 2027", "school", "2027-08-16", "2027-09-12", false]
];
export const seasonalWindows: SeasonalWindow[] = WINDOW_ROWS.map(([id, name, kind, start, end, approximate]) => ({ id, name, kind, start: at(start), end: at(end), approximate }));

/** Illustrative thresholds (BR3). The 2C authority engine applies the most demanding matching row. */
export const authorityRules: AuthorityRule[] = [
  { id: "auth-1", minAmount: 0, maxAmount: 149_999, mechanicIds: [], partnerTiers: [], steps: ["funds"], approverLevel: 0, label: "Below AED 150K: funds step only" },
  { id: "auth-2", minAmount: 150_000, maxAmount: 500_000, mechanicIds: [], partnerTiers: ["key", "standard"], steps: ["funds", "authority"], approverLevel: 1, label: "AED 150K–500K: Head of Sales" },
  { id: "auth-3", minAmount: 150_000, maxAmount: 500_000, mechanicIds: [], partnerTiers: ["strategic"], steps: ["funds", "authority"], approverLevel: 2, label: "AED 150K–500K at a strategic account: General Manager" },
  { id: "auth-4", minAmount: 500_001, maxAmount: null, mechanicIds: [], partnerTiers: [], steps: ["funds", "authority"], approverLevel: 2, label: "Above AED 500K: General Manager" },
  { id: "auth-5", minAmount: 0, maxAmount: null, mechanicIds: ["mech-listing", "mech-loyalty"], partnerTiers: [], steps: ["funds", "authority"], approverLevel: 1, label: "Listing fees and loyalty co-op: at least Head of Sales" }
];

export const policies: Policy[] = [
  {
    id: "policy-default",
    claimTolerancePct: 0.02,
    evidenceCoverageThreshold: 0.9,
    straightThroughConfidence: 0.9,
    straightThroughValueLimit: 150_000,
    intakeConfidenceMin: 0.85,
    disputeSlaDays: 10,
    envelopeWarnPct: 0.9,
    envelopeHoldPct: 1,
    geofenceRadiusM: 150,
    readinessReminderHours: 1,
    evidenceChaseDaysBefore: 5
  }
];

export const agentPolicies: AgentPolicy[] = [
  { id: "ap-claim-intake", agent: "claim_intake", enabled: true, values: { minExtractionConfidence: 0.85 } },
  { id: "ap-exception-worker", agent: "exception_worker", enabled: true, values: { widenedTolerancePct: 0.03 } },
  { id: "ap-settler", agent: "straight_through_settler", enabled: true, values: { minConfidence: 0.9, valueLimit: 150_000 } },
  { id: "ap-principal-reporter", agent: "principal_reporter", enabled: true, values: { minEvidenceCoverage: 0.9 } },
  { id: "ap-next-cycle", agent: "next_cycle_planner", enabled: true, values: { maxEnvelopeShare: 0.3 } },
  { id: "ap-budget-guardian", agent: "budget_guardian", enabled: true, values: { warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 } },
  { id: "ap-evidence-chaser", agent: "evidence_chaser", enabled: true, values: { chaseDaysBefore: 5, escalateDaysBefore: 2 } },
  { id: "ap-deadline-shepherd", agent: "deadline_shepherd", enabled: true, values: { reminderHours: 1 } }
];

export const aiSettings: AiSettings[] = [
  { id: "ai-settings", model: "gemini-3.8-flash", liveModel: "gemini-3.8-live", keyStatus: "not_configured", dailyCallCap: 400, features: { forecast: true, photoCheck: true, claimReader: true, disputeDrafter: true, copilot: true, voice: true } }
];
