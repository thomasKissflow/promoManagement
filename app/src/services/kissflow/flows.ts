// The Kissflow flows the services read (blueprint v1.1 on Promotion_Management_POC_A00, runs/promotion-governance in
// the backend worktree). Flow ids are the engine's `${slug(name)}_A00` (confirmed in apply-state/id-map.json).
// Item ids are NOT bundled: hydrate.ts builds the business id ↔ Kissflow item id map at load from each flow's
// business-id field (`key`), so a record created after the seed resolves the same way.

export type FlowFamily = "form" | "process" | "case";

export interface FlowDef {
  key: FlowKey;
  /** The IR flow name, e.g. "PG Promotion". */
  name: string;
  /** Kissflow flow id, e.g. "PG_Promotion_A00". */
  id: string;
  family: FlowFamily;
  /** The field that carries the business id: the World id itself, or a title that starts with it ("PRM-2026-0142-L1 · …"). */
  businessKey: string;
  /** Large simulated series (sell-out, ERP invoices): read once and cached for the session. */
  sessionCached?: boolean;
  /**
   * Process list endpoints return only the view's columns unless the request names them (probed 25 Sep: a named
   * column list is honoured). Every field the inverse mapping reads, plus the step and status.
   */
  columns?: readonly string[];
  /**
   * Configuration a role may not be granted (the 10 internal-only configuration flows: external roles read only
   * activity types, the stage map and dispute routes). A permission refusal reads as empty and "restricted", not as a
   * failed load, so an external login opens normally; any other error still fails the load.
   */
  restrictedOk?: boolean;
}

export const FLOW_KEYS = [
  "principal", "category", "retailPartner", "mechanic", "seasonalWindow", "policy", "aiSettings", "brand", "sku", "authorityMatrix",
  "person", "store", "tradeBudget", "supportEnvelope", "erpInvoice", "sellOut", "envelopeRequest", "promotion", "promotionLine", "changeRequest",
  "storeReadiness", "storeVisit", "evidence", "scorecard", "claim", "claimDocument", "settlement", "postingLine", "claimLine", "matchResult",
  "claimPack", "agentRun", "aiOutput", "claimPackLine", "dispute",
  // Rebase Phase 5 (PHASE45-FLOWS.md): the catalogue, the agreement and its rows, then the settlement before its accruals.
  "agreementElement", "agreement", "agreementTerm", "agreementAnnexure", "rebateSettlement", "rebateAccrual",
  // The configuration flows (rebase T1.1), before the activity log: a configuration write's log row points at its row.
  "legalEntity", "salesUnit", "activityType", "approverDirectory", "delegation", "notificationRule", "notificationLog", "stageMap", "taxClass", "glAccount", "postingRule",
  "principalMargin", "disputeRoute",
  "activityLog"
] as const;
export type FlowKey = (typeof FLOW_KEYS)[number];

const PROCESS_STATE = ["_current_step", "_status", "_created_at"];

/**
 * The trade-activity fields the forward map writes (rebase T2.1, TRADE-ACTIVITY.md): the process list must name them
 * to return them. A test keeps this equal to forward.ts TRADE_ACTIVITY_FIELD_IDS.
 */
export const TRADE_ACTIVITY_COLUMNS: readonly string[] = [
  "Legal_Entity", "Sales_Unit", "Account_Level", "Customer_Group", "Outlet_Class", "Settlement_Account", "Currency_Code", "Activity_Type", "Activity_Class", "Activity_Type_Name", "Posting_Class",
  "Planned_Tax", "Planned_Spend_Incl_Tax", "Principal_Cofunding_Pct", "Principal_Reference", "Is_Sell_Out", "Supporting_Document_Ref", "Bulk_Batch", "Bulk_Sequence", "Principal_Checkpoint",
  "Principal_Workspace", "Customer_Engagement", "Readiness_Required", "Review_Required", "Funds_Review_Required", "Principal_Approval_Required", "Level_1_Approver", "Level_1_Escalation",
  "Level_1_Approved_By", "Level_1_Approved_On", "SLA_Breached_L1", "Level_2_Approver", "Level_2_Escalation", "Level_2_Approved_By", "Level_2_Approved_On", "SLA_Breached_L2", "Level_3_Approver",
  "Level_3_Escalation", "Level_3_Approved_By", "Level_3_Approved_On", "SLA_Breached_L3", "Level_4_Approver", "Level_4_Escalation", "Level_4_Approved_By", "Level_4_Approved_On", "SLA_Breached_L4",
  "Approval_SLA_Days", "Routing_JSON", "Routing_Hash", "Routing_Explanation", "No_Match_Levels", "Finance_Reviewer", "Posting_Approver", "Stage_Code", "Activity_Status", "Send_Back_Count",
  "Revision_Round", "Proof_Due_Date", "Principal_Decision", "Principal_Decision_Reason", "Activity_Cancelled", "Cancellation_Reason", "Cancel_Final_Actor", "Agreement_Issued", "Claim_Source",
  "Finance_Decision",
  // Phase 3 (T3.3)
  "Proof_Overdue", "Claim_Total_Gross", "Claim_Base", "Claim_Tax", "Deduction", "Statement_Reference", "Statement_Amount", "Deduction_Claim_Amount", "Deduction_Proof_Ref", "Deduction_Invoice_No",
  "Deduction_Contract_No", "Cofunding_Initial", "Finance_Comments", "Comments_For_Principal", "Principal_Origin", "Fund_Check", "Fund_Available_At_Check", "Recovery_Method", "Principal_Tax_Calculated",
  "Margin_Pct", "Posting_Set", "ERP_Status", "Reapproval_R3_Required", "Reapproval_R4_Required", "Principal_Acceptance_Required", "Principal_Acceptance", "Dispute_Reason", "Dispute_Route_To",
  "Requires_Extra_Approval", "Dispute_SLA_Days", "Dispute_Approver", "Dispute_Extra_Approver", "Dispute_Response", "Actual_Spend",
  // Phase 4 (T4.2): the cancel applied through a change request, the revise flag and scope, the retroactive claim's words
  "Cancel_Raised_By", "Cancel_Raised_On", "Cancel_Raised_Stage", "Cancel_Phase", "Cancel_Approver", "Revise_Requested", "Revision_Scope", "Unrecognised_Description"
];

/** The PG Deduction fields the forward map writes (rebase T3.1 Statement, Matching and Close sections). */
export const DEDUCTION_COLUMNS: readonly string[] = [
  "Intake_Channel", "Settlement_Account", "Statement_Reference", "Statement_Amount", "Statement_Date", "Deduction_Description", "Principal", "Supporting_Document_Ref", "Pre_Rebase", "Matched_Amount",
  "Unmatched_Amount", "Classification", "Link_Status", "Linked_At", "Linked_By_Name", "Match_Note", "Close_Outcome", "Close_Note", "Closed_At",
  // Phase 4 (T4.2): the route to the sales unit claim, the claim, the write-off approval
  "Suspected_Sales_Units", "Claim_Route", "Claimers", "Claimed_Amount", "Write_off_Decision_Note", "Write_off_Approved_On"
];

const DEFS: Array<Omit<FlowDef, "id"> & { id?: string }> = [
  { key: "principal", name: "PG Principal", family: "form", businessKey: "Principal_Code" },
  { key: "category", name: "PG Category", family: "form", businessKey: "Category_Code" },
  { key: "retailPartner", name: "PG Retail Partner", family: "form", businessKey: "Partner_Code" },
  { key: "mechanic", name: "PG Mechanic", family: "form", businessKey: "Mechanic_Code" },
  { key: "seasonalWindow", name: "PG Seasonal Window", family: "form", businessKey: "Window_Code" },
  { key: "policy", name: "PG Policy", family: "form", businessKey: "Policy_Key" },
  { key: "aiSettings", name: "PG AI Settings", family: "form", businessKey: "Setting_Key" },
  { key: "brand", name: "PG Brand", family: "form", businessKey: "Brand_Code" },
  { key: "sku", name: "PG SKU", family: "form", businessKey: "SKU_Code" },
  { key: "authorityMatrix", name: "PG Authority Matrix", family: "form", businessKey: "Rule_Name" },
  { key: "person", name: "PG Person", family: "form", businessKey: "Person_Name" },
  { key: "store", name: "PG Store", family: "form", businessKey: "Store_Code" },
  { key: "tradeBudget", name: "PG Trade Budget", family: "form", businessKey: "Budget_Notes" },
  { key: "supportEnvelope", name: "PG Support Envelope", family: "form", businessKey: "Envelope_Reference" },
  { key: "erpInvoice", name: "PG ERP Invoice", family: "form", businessKey: "Invoice_Number", sessionCached: true },
  { key: "sellOut", name: "PG Sell-Out", id: "PG_Sell_Out_A00", family: "form", businessKey: "Sell_Out_Title", sessionCached: true },
  {
    key: "envelopeRequest", name: "PG Envelope Request", family: "process", businessKey: "Request_Reference",
    columns: ["Request_Title", "Request_Reference", "Brand_Codes", "Request_Type", "Support_Envelope", "Principal_Name", "Requested_Amount", "Current_Cap", "Proposed_Cap", "Requested_Period_Start", "Requested_Period_End", "Justification", "Principal_Decision_Note", "Principal_Decided_On", "Approved_Amount", ...PROCESS_STATE]
  },
  {
    key: "promotion", name: "PG Promotion", family: "process", businessKey: "Promotion_Reference",
    columns: [
      "Promotion_Title", "Promotion_Reference", "Principal", "Retail_Partner", "Support_Envelope", "Primary_Category", "Primary_Brand", "Seasonal_Window", "Promotion_Owner", "Objective", "Success_Metric", "Start_Date", "End_Date", "Origin",
      "Source_Promotion_Number", "Source_Promotion_Id", "Planned_Spend", "Store_Count", "Store_Codes", "On_Hold", "Held_By", "Held_At", "Hold_Reason", "Line_Count", "Principal_Agreed_On", "Retail_Partner_Agreed_On", "Agreed_Slots",
      "Authority_Required", "Required_Authority_Level", "Required_Authority_Label", "Requested_Spend", "Funds_Decision_Note", "Funds_Approved_On", "Authority_Decision_Note", "Authority_Approved_On", "Terms_Language", "Terms_Generated_At",
      "Terms_Published_On", "Terms_Accepted_On", "Accepted_By_Name", "Committed_Slots", "ERP_Order_Reference", "Readiness_Window_Closes_At", "Stores_Confirmed", "Stores_Short", "Stores_Verified", "Evidence_Coverage_Pct", "Open_Issues",
      "Claimed_Amount", "Settled_Amount", "Recovered_Amount", "Written_Off_Amount", "Actual_Volume", "Baselined_Uplift_Pct", "Trade_ROI", "Reviewed_On", "Next_Cycle_Draft_Id", ...TRADE_ACTIVITY_COLUMNS, ...PROCESS_STATE
    ]
  },
  { key: "promotionLine", name: "PG Promotion Line", family: "form", businessKey: "Line_Title" },
  {
    // Rebase Phase 4 (PHASE45-FLOWS.md, D125): Request → (guard, never entered) → Completed.
    key: "changeRequest", name: "PG Change Request", family: "process", businessKey: "Change_Reference",
    columns: [
      "Change_Title", "Change_Reference", "Change_Type", "Target_Activity", "Requester_Person", "Requester_Name", "Requested_At", "Apply_Mode", "Eligibility_Result", "Reason_To_Revise", "New_Start", "New_End",
      "New_Sub_Type", "Line_Changes", "Cancel_Reason", ...PROCESS_STATE
    ]
  },
  { key: "storeReadiness", name: "PG Store Readiness", family: "form", businessKey: "Readiness_Title" },
  { key: "storeVisit", name: "PG Store Visit", family: "form", businessKey: "Visit_Title" },
  { key: "evidence", name: "PG Evidence", family: "form", businessKey: "Evidence_Title" },
  { key: "scorecard", name: "PG Scorecard", family: "form", businessKey: "Scorecard_Title" },
  {
    // PG Claim is shown as PG Deduction (rebase T3.1, D53; the flow id and IR name are kept).
    key: "claim", name: "PG Claim", family: "process", businessKey: "Claim_Reference",
    columns: [
      "Claim_Title", "Claim_Reference", "Promotion", "Retail_Partner", "Retailer_Document_Number", "Claim_Format", "Claim_Language", "Claim_Date", "Claim_Period_From", "Claim_Period_To", "Claimed_Total", "Planned_Spend", "Line_Count",
      "Intake_Confidence", "Intake_By", "Accepted_Amount", "Disputed_Amount", "Evidence_Blocked_Amount", "Duplicate_Amount", "Write_off_Amount", "Settled_Amount", "Recovered_Amount", "Written_Off_Amount", "Settlement_Completed_On",
      ...DEDUCTION_COLUMNS, ...PROCESS_STATE
    ]
  },
  { key: "claimDocument", name: "PG Claim Document", family: "form", businessKey: "Retailer_Document_Number" },
  // PG Settlement is shown as PG Posting Set; its documents are PG Posting Line rows (rebase T3.1, D54, D67).
  { key: "settlement", name: "PG Settlement", family: "form", businessKey: "Settlement_Title" },
  { key: "postingLine", name: "PG Posting Line", family: "form", businessKey: "Posting_Line_Title" },
  { key: "claimLine", name: "PG Claim Line", family: "form", businessKey: "Claim_Line_Title" },
  { key: "matchResult", name: "PG Match Result", family: "form", businessKey: "Match_Title" },
  {
    key: "claimPack", name: "PG Claim Pack", family: "process", businessKey: "Pack_Reference",
    columns: [
      "Pack_Title", "Pack_Reference", "Principal", "Promotion", "Pack_Cadence", "Pack_Period_From", "Pack_Period_To", "Pack_Amount", "Promotion_Count", "Evidence_Coverage_Pct", "Pack_Summary", "Principal_Confirmed_On", "Confirmed_Amount",
      "Statement_Number", "Statement_Amount", "Payment_Amount", "Payment_Date", "Payment_Reference", ...PROCESS_STATE
    ]
  },
  { key: "agentRun", name: "PG Agent Run", family: "form", businessKey: "Run_Title" },
  { key: "aiOutput", name: "PG AI Output", id: "PG_AI_Output_A00", family: "form", businessKey: "Output_Title" },
  { key: "claimPackLine", name: "PG Claim Pack Line", family: "form", businessKey: "Pack_Line_Title" },
  { key: "dispute", name: "PG Dispute", family: "case", businessKey: "Dispute_Title" },
  // Rebase Phase 5 (PHASE45-FLOWS.md, D128, D129). Element_Code, Agreement_Reference and Settlement_Reference carry the
  // business id as is; term, annexure and accrual titles lead with it ("AGR-HAL-PAL-001-T01 · …").
  { key: "agreementElement", name: "PG Agreement Element", family: "form", businessKey: "Element_Code" },
  {
    key: "agreement", name: "PG Trade Agreement", family: "process", businessKey: "Agreement_Reference",
    columns: [
      "Agreement_Title", "Agreement_Reference", "Agreement_Kind", "Legal_Entity", "Principal", "Account_Level", "Customer_Account", "Settlement_Account", "Sales_Units", "Routing_Sales_Unit", "Brand", "Category",
      "Start_Date", "End_Date", "Rebate_Base", "VAT_Basis", "Combo_Key", "Supersedes", "Level_1_Approver", "Level_2_Approver", "Principal_Approval_Required", "Level_1_Approved_By", "Level_1_Approved_On",
      "Level_2_Approved_By", "Level_2_Approved_On", "Send_Back_Count", "Principal_Decision", "Principal_Decision_Reason", "Terminated", "Terminate_Date", "Superseded", "Superseded_By", "Agreement_Document_Ref",
      "Remarks", ...PROCESS_STATE
    ]
  },
  { key: "agreementTerm", name: "PG Agreement Term", family: "form", businessKey: "Term_Title" },
  { key: "agreementAnnexure", name: "PG Agreement Annexure", family: "form", businessKey: "Annexure_Title" },
  {
    key: "rebateSettlement", name: "PG Rebate Settlement", family: "process", businessKey: "Settlement_Reference",
    columns: [
      "Settlement_Title", "Settlement_Reference", "Agreement", "Principal", "Customer_Account", "Legal_Entity", "Period_Key", "Period_Start", "Period_End", "Settlement_Key", "Accrual_Count", "Total_Gross",
      "Total_Base", "Total_Tax", "Principal_Share", "Distributor_Share", "Finance_Comments", "Reviewed_By_Person", "Reviewed_At", "Posting_Set", "ERP_Doc_Numbers", "Posted_At", "Remarks", ...PROCESS_STATE
    ]
  },
  { key: "rebateAccrual", name: "PG Rebate Accrual", family: "form", businessKey: "Accrual_Title" },
  // Configuration (runs/promotion-governance/CONFIG-FLOWS.md). Rows whose business key is a code carry it as is and the
  // World id derives from it (inverse.ts CONFIG_ID); the others lead their title with the World id ("le-main · …").
  { key: "legalEntity", name: "PG Legal Entity", family: "form", businessKey: "Entity_Name" , restrictedOk: true },
  { key: "salesUnit", name: "PG Sales Unit", family: "form", businessKey: "Unit_Name" , restrictedOk: true },
  { key: "activityType", name: "PG Activity Type", family: "form", businessKey: "Type_Name" , restrictedOk: true },
  { key: "approverDirectory", name: "PG Approver Directory", family: "form", businessKey: "Directory_Key" , restrictedOk: true },
  { key: "delegation", name: "PG Delegation", family: "form", businessKey: "Delegation_Title" , restrictedOk: true },
  { key: "notificationRule", name: "PG Notification Rule", family: "form", businessKey: "Rule_Code" , restrictedOk: true },
  { key: "notificationLog", name: "PG Notification Log", family: "form", businessKey: "Log_Subject" , restrictedOk: true },
  { key: "stageMap", name: "PG Stage Map", family: "form", businessKey: "Stage_Code" , restrictedOk: true },
  { key: "taxClass", name: "PG Tax Class", family: "form", businessKey: "Tax_Class_Name" , restrictedOk: true },
  { key: "glAccount", name: "PG GL Account", family: "form", businessKey: "GL_Name" , restrictedOk: true },
  { key: "postingRule", name: "PG Posting Rule", family: "form", businessKey: "Rule_Label" , restrictedOk: true },
  { key: "principalMargin", name: "PG Principal Margin", family: "form", businessKey: "Margin_Label" , restrictedOk: true },
  { key: "disputeRoute", name: "PG Dispute Route", family: "form", businessKey: "Route_Name" , restrictedOk: true },
  { key: "activityLog", name: "PG Activity Log", family: "form", businessKey: "Log_Title" }
];

/** The engine's flow id: "PG Sell-Out" → "PG_Sell_Out_A00". */
export const flowIdOf = (name: string): string => `${name.replace(/[^A-Za-z0-9]+/g, "_")}_A00`;

export const FLOWS: Record<FlowKey, FlowDef> = Object.fromEntries(DEFS.map((d) => [d.key, { ...d, id: d.id ?? flowIdOf(d.name) }])) as Record<FlowKey, FlowDef>;

/** In load order (masters first, the large simulated series next, then the records), as the seeding plan orders them. */
export const FLOW_LIST: readonly FlowDef[] = FLOW_KEYS.map((k) => FLOWS[k]);
