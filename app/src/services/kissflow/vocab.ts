// Seed enum ↔ Kissflow list item, copied exactly from tooling/kf/seed/mapping.mjs `V` (the seeding map). Reads invert
// these; part 2's writes use them forwards. A vocabulary change must be made in both places.
import { CONFIG_LABELS, type AgentKey, type RecordKind, type RoleKey } from "@/domain/types";

export const V = {
  persona: { executive: "Executive", claims: "Claims Analyst", trade: "Trade Marketing", finance: "Commercial Finance", approver: "Approver", field: "Field Merchandiser", principal: "Principal", retail: "Retail Partner", admin: "Admin" } satisfies Record<RoleKey, string>,
  orgType: { distributor: "Distributor", principal: "Principal", retail: "Retail Partner" },
  authorityLevel: { 0: "None", 1: "Head of Sales", 2: "General Manager" },
  accountTier: { strategic: "Tier 1 Key Account", key: "Tier 2", standard: "Tier 3" },
  channel: { hypermarket: "Hypermarket", supermarket: "Supermarket", cash_and_carry: "Wholesale" },
  claimFormat: { pdf_deduction_note: "PDF Deduction Note", excel_claim: "Excel Claim", scanned_image: "Image" },
  language: { en: "English", ar: "Arabic", "en+ar": "English and Arabic" },
  cadence: { per_promotion: "Per Promotion", monthly: "Monthly" },
  uom: { case: "Case" },
  calcRule: {
    units_x_unit_rate: "Units x Discount per Unit", free_units_x_unit_cost: "Free Units x Unit Cost", units_above_threshold_x_rate: "Units above Threshold x Rate", fee_x_store_weeks: "Fee x Stores x Weeks",
    fee_x_sku_stores: "Fixed Fee per SKU per Store", fixed_fee: "Fixed Fee", sessions_x_cost: "Sessions x Cost", spend_x_coop_rate: "Spend x Co-op Rate"
  },
  agent: {
    claim_intake: "Claim Intake", exception_worker: "Exception Queue Worker", straight_through_settler: "Straight-Through Settler", principal_reporter: "Principal Reporter", next_cycle_planner: "Next-Cycle Planner",
    budget_guardian: "Budget Guardian", evidence_chaser: "Evidence Chaser", deadline_shepherd: "Deadline Shepherd",
    // Not an item of the PG Agent list: the forward map leaves Agent blank for it and Actor_Name carries the name (D136).
    rebate_accruer: "Rebate Accruer"
  } satisfies Record<AgentKey, string>,
  envelopeStatus: { requested: "Requested", approved: "Approved", closed: "Closed" },
  requestType: { new: "New Envelope", top_up: "Top-up" },
  origin: { manual: "Manual", agent: "Next-Cycle Planner" },
  visitStatus: { scheduled: "Scheduled", completed: "Complete", missed: "Missed" },
  check: { pass: "Pass", warn: "Partial", fail: "Fail" },
  geofence: { inside: "Pass", outside: "Fail", unknown: "Not Checked" },
  evidenceSource: { field: "Merchandiser", retailer: "Retail Partner" },
  intakeChannel: { partner_upload: "Partner Upload", email_inbox: "Email (simulated)", whatsapp_inbox: "WhatsApp (simulated)" },
  extractionSource: { ai: "Gemini", kissflow_native: "Kissflow Document Extraction", manual: "Manual" },
  intakeBy: { ai: "Agent", kissflow_native: "System", manual: "Human" },
  actorType: { human: "Human", agent: "Agent" },
  disputeReason: { missing_evidence: "Missing Evidence", duplicate: "Duplicate Deduction", over_claim: "Over-claim vs Plan", price_mismatch: "Pricing Issue", not_in_plan: "Other" },
  disputeStatus: { raised: "Raised", with_retailer: "With Counterparty", responded: "Responded", resolved: "Resolved", written_off: "Written Off" },
  erpPosting: { queued: "Requested", posted: "Posted" },
  runOutcome: { done: "Done", escalated: "Escalated", skipped: "Skipped" },
  trigger: { event: "Event", clock: "Clock", manual: "Run Now" },
  aiFeature: {
    claim_extraction_note: "F7 Claim Document Reader", match_explanation: "F8 Match Explanation", dispute_letter: "F9 Dispute Letter", approval_brief: "F4 Approval Brief", funds_risk_note: "F2 Funds Risk",
    forecast_narrative: "F1 Forecast", review_verdict: "F10 Review Verdict", next_cycle_rationale: "Agent Narrative", claim_pack_narrative: "Agent Narrative", photo_check_note: "F6 Shelf Photo Check", terms_text: "F5 Trade Terms",
    reallocation_note: "Agent Narrative", voice_update: "F12 Voice"
  },
  aiState: { ready: "Ready", preview: "Preview", stale: "Stale", unavailable: "Unavailable" },
  checkSource: { ai: "AI", rules: "Rules" },
  issueType: { display: "Missing Display", price: "Price Tag", skus: "Missing SKUs" },
  overrideVerdict: { pass: "Verified", warn: "Needs Review", fail: "Rejected" },
  // Rebase T1.3: the principal's claim pack cadence (PG Pack Cadence, + Both) and every configuration list (one source:
  // the domain's CONFIG_LABELS, whose labels are the T1.1 list items exactly).
  packCadence: { per_activity: "Per Promotion", monthly: "Monthly", both: "Both" },
  config: CONFIG_LABELS
} as const;

/**
 * RecordRef kind → PG Record Type item (mapping.mjs RECORD_KIND). Several kinds share an item (terms and next-cycle
 * recommendations live on PG Promotion; credit notes on PG Settlement), and agent runs and AI outputs have none; the
 * reader tells them apart by which collection holds the Record_Number id.
 */
export const RECORD_TYPE = {
  promotion: "Promotion", promotionLine: "Promotion Line", envelope: "Support Envelope", envelopeRequest: "Envelope Request", tradeTerms: "Promotion", storeReadiness: "Store Readiness", storeVisit: "Store Visit",
  evidence: "Evidence", claim: "Claim", claimLine: "Claim Line", dispute: "Dispute", settlement: "Settlement", creditNote: "Settlement", claimPack: "Claim Pack", scorecard: "Scorecard", recommendation: "Promotion",
  agentPolicy: "Policy", agentRun: null, aiOutput: null,
  // Configuration rows (PG Record Type, extended in T1.1). The outbox has no item: the reader finds it by its id.
  legalEntity: "Legal Entity", salesUnit: "Sales Unit", activityType: "Activity Type", approvalRule: "Approval Rule", directoryRow: "Approver Directory", delegation: "Delegation",
  notificationRule: "Notification Rule", notification: null, stageMapRow: "Stage Map", taxClass: "Tax Class", glAccount: "GL Account", postingRule: "Posting Rule", principalMargin: "Principal Margin",
  disputeRoute: "Dispute Route", policySetting: "Policy",
  // Masters edited in Admin › Masters (T1.4)
  principal: "Principal", retailPartner: "Customer Account", person: "Person",
  // Rebase Phase 5: PG Record Type has no agreement or rebate item; the reader finds the record by its id.
  agreement: null, rebateSettlement: null
} as const satisfies Record<RecordKind, string | null>;

/** The distributor is not a Kissflow record: the UI constant app/roles.ts DISTRIBUTOR (D13). */
export const DISTRIBUTOR_NAME = "Crescent Bay Distribution";

/** Tolerance record fields ↔ PG Policy keys (mapping.mjs POLICY_KEYS). */
export const POLICY_FIELDS = [
  "claimTolerancePct", "evidenceCoverageThreshold", "straightThroughConfidence", "straightThroughValueLimit", "intakeConfidenceMin", "disputeSlaDays", "envelopeWarnPct", "envelopeHoldPct", "geofenceRadiusM",
  "readinessReminderHours", "evidenceChaseDaysBefore"
] as const;
