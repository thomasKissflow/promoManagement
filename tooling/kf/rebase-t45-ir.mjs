#!/usr/bin/env node
// Rebase T4.1 + T5.1 (plan 2026-10-20 phases 4 and 5, POC scope; design v2 §2.6, §2.8, §2.9; decisions D125–D130
// Proposed here): the Phase 4 and 5 backend IR, offline. This file is the single source for what T4.1/T5.1 change in
// runs/promotion-governance/app-spec.json. Every change is ADDITIVE: new flows, new lists, new grant rows; no live
// field, step, list item or grant changes; on PG Trade Activity one clause is ANDed onto 7 step conditions (D127).
//   Phase 4
//   • PG Change Request: NEW process (D125; the published PG Plan Change graph is not reshaped). Request (CHG.REQ,
//     StartEvent) → Production apply (guard, never entered in the POC: Apply_Mode = "M3", D125) → Completed (CHG.DONE).
//     Revise and Cancel fields per §2.6; the revise's line changes travel in the request (Line_Changes, D126).
//   • PG Trade Activity: fields and permissions unchanged (auditPhase4() proves every Phase 4 write is already permitted
//     at its step, D126). Its only change is the dates-only revise gate the app asked for (app D120; D127 here): on a
//     dates-only revise (Revise_Requested = Yes, Revision_Scope = Dates only) levels 2–4 (and their twins) run only when
//     no lower level is of record, and Principal approval is skipped; one clause ANDed onto 7 step conditions, a no-op
//     for every item that is not in a dates-only revise. Applied on the live draft with workflow-ext setCondition.
//   • PG Deduction, PG Activity Line: unchanged.
//   • grants: PG Change Request for the actor roles of record; Approver Editable on PG Claim (claimers act at
//     DED.UNIT_CLAIM: step actors must be members) and ReadOnly on PG Claim Line.
//   Phase 5
//   • PG Trade Agreement: NEW process. Draft (AGR.DRAFT) → Approval level 1 / 2 (field assignees Level_1/2_Approver with
//     NOT(ISBLANK())) → Principal approval (conditional) → Returned by principal (+ goto back to level 1) → Active →
//     Expired (skipped when superseded) → Closed (AGR.CLOSED, EndEvent). Header per §2.8 at POC depth (D128).
//   • PG Agreement Term, PG Agreement Annexure, PG Agreement Element (catalogue), PG Rebate Accrual: NEW dataforms.
//   • PG Rebate Settlement: NEW process. Finance review (REB.FIN, StartEvent, Claims Analyst) → Posting approval
//     (Commercial Finance) → ERP posting (Commercial Finance; the Settler completes it, simulated) → Completed (D129).
//   • 11 new lists; grants per design §5 (agreement owner Commercial Finance; L1/L2 through the Approver role; Principal
//     at AGR.PRINCIPAL; Claims Analyst at REB.FIN; Commercial Finance at REB.POST_APPR / REB.ERP; read where screens
//     need it), never above Editable (D130).
// What the engine cannot author (field assignees, the goto, Reject / Withdraw hidden, send-back targets, function
// categories) is derived from the IR steps by extOf() and applied with tooling/kf/workflow-ext.mjs (applyExt).
// Generic content only (fictional seed names live in the app; no customer data here).
//
// usage  node tooling/kf/rebase-t45-ir.mjs            print what --write would change (no file written)
//        node tooling/kf/rebase-t45-ir.mjs --write    patch app-spec.json in place (idempotent)
//        node tooling/kf/rebase-t45-ir.mjs --check    graph checks of the three new processes + the Phase 4 audit (exit 1 on a problem)
//        node tooling/kf/rebase-t45-ir.mjs --doc      (re)write runs/promotion-governance/PHASE45-FLOWS.md
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as T21 from "./rebase-t21-ir.mjs";
import * as T31 from "./rebase-t31-ir.mjs";
import { applyExt, fixFunctionCategories } from "./workflow-ext.mjs";
import { fixComparisonCategory } from "./patch-comparisons.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SPEC = join(ROOT, "runs/promotion-governance/app-spec.json");
export const DOC = join(ROOT, "runs/promotion-governance/PHASE45-FLOWS.md");
const { validateBlob, checkHygiene } = await import(join(ROOT, "engine", "validators.mjs"));

export const APP_ID = T21.APP_ID;
/** The IR that is live: T3.5 applied the T3.1 IR (1aa91aa); no flow changed since. */
export const BASE_REF = "1aa91aa";
export const { slugId, nameOf } = T21;
export const CHG = "PG Change Request", AGR = "PG Trade Agreement", TERM = "PG Agreement Term", ANNEX = "PG Agreement Annexure";
export const ELEMENT = "PG Agreement Element", ACCRUAL = "PG Rebate Accrual", REB = "PG Rebate Settlement";
export const PROCESSES = [CHG, AGR, REB];
/** New flows in creation order (parents first); appended to ir.forms in this order. */
export const NEW_FLOW_NAMES = [ELEMENT, AGR, TERM, ANNEX, REB, ACCRUAL, CHG];

// ── lists (all new; plain words: no "%" or "&" in list items, D130) ──────────────────────────────────────────
export const NEW_LISTS = [
  ["PG Change Request Type", ["Revise", "Cancel"]], // Amend agreement trimmed for the POC (plan)
  ["PG Apply Mode", ["M1", "M2", "M3"]],
  ["PG Agreement Kind", ["New", "Renewal"]],
  ["PG Rebate Base", ["Net sales excluding excise", "Net sales including excise", "Gross revenue including excise", "Gross revenue excluding excise", "Units sold including free goods", "Units sold excluding free goods"]],
  ["PG VAT Basis", ["Excluding VAT", "Including VAT"]],
  ["PG Element Family", ["Visibility and space", "Rebates and loyalty", "Data and participation", "Listing and fees", "Logistics and channel", "Events", "Advertising"]],
  ["PG Calc Type", ["Slab on sales", "Fixed annual"]],
  ["PG Funded By", ["Distributor", "Principal", "Shared"]],
  ["PG Rebate Frequency", ["Monthly", "Quarterly", "Half-yearly", "Yearly", "On actuals"]],
  ["PG Accrual Basis", ["Sales", "Fixed"]],
  ["PG Accrual Status", ["Pending", "In settlement", "Settled", "Void"]],
];

// ── field helpers (same shapes as rebase-t31-ir.mjs) ─────────────────────────────────────────────────────────
const F = (type) => (id, section, x = {}) => ({ id, name: nameOf(id), type, ...(section ? { section } : {}), ...x });
const T = F("Text"), TA = F("Textarea"), N = F("Number"), D = F("Date"), DT = F("DateTime"), U = F("User"), MU = F("MultiUser");
const S = (id, section, list) => ({ ...F("Select")(id, section), referredList: list });
const LOOKUP = {
  "PG Promotion": [{ name: "Promotion Title", id: "Promotion_Title", type: "Text" }, { name: "Promotion Reference", id: "Promotion_Reference", type: "Text" }],
  "PG Activity Type": [{ name: "Type Name", id: "Type_Name", type: "Text" }],
  "PG Legal Entity": [{ name: "Entity Name", id: "Entity_Name", type: "Text" }],
  "PG Principal": [{ name: "Principal Name", id: "Principal_Name", type: "Text" }],
  "PG Retail Partner": [{ name: "Retail Partner Name", id: "Retail_Partner_Name", type: "Text" }],
  "PG Sales Unit": [{ name: "Unit Name", id: "Unit_Name", type: "Text" }],
  "PG Brand": [{ name: "Brand Name", id: "Brand_Name", type: "Text" }],
  "PG Category": [{ name: "Category Name", id: "Category_Name", type: "Text" }],
  "PG Settlement": [{ name: "Settlement Title", id: "Settlement_Title", type: "Text" }, { name: "Credit Note Reference", id: "Credit_Note_Reference", type: "Text" }],
  [AGR]: [{ name: "Agreement Title", id: "Agreement_Title", type: "Text" }, { name: "Agreement Reference", id: "Agreement_Reference", type: "Text" }],
  [TERM]: [{ name: "Term Title", id: "Term_Title", type: "Text" }],
  [ELEMENT]: [{ name: "Element Name", id: "Element_Name", type: "Text" }],
  [REB]: [{ name: "Settlement Title", id: "Settlement_Title", type: "Text" }, { name: "Settlement Reference", id: "Settlement_Reference", type: "Text" }],
};
const R = (id, section, ref) => ({ ...F("Reference")(id, section), ref, lookup: LOOKUP[ref] });
const YN = "PG Yes No";

// ── conditions (binary AND only; "=" on Selects; NOT(ISBLANK()) on every field assignee: probe P3) ─────────────
const and = (...xs) => (xs.length === 1 ? xs[0] : `AND(${xs[0]}, ${and(...xs.slice(1))})`);
const eqv = (f, v) => `${f} = "${v}"`;
const set = (f) => `NOT(ISBLANK(${f}))`;
const not = (x) => `NOT(${x})`;
const or = (...xs) => (xs.length === 1 ? xs[0] : `OR(${xs[0]}, ${or(...xs.slice(1))})`);

/** Per-step permissions: every section explicit (ReadOnly unless listed), Hidden sections, then field overrides by NAME. */
const perms = (sections) => ({ E = [], H = [], fE = [] } = {}) => {
  const out = {};
  for (const s of sections) out[s] = H.includes(s) ? "Hidden" : E.includes(s) ? "Editable" : "ReadOnly";
  for (const f of fE) out[nameOf(f)] = "Editable";
  return out;
};
const stepOf = (P) => ({ perm, ...x }) => ({ send_back_to: "Hidden", withdraw_hidden: true, ...x, field_permissions: P(perm) });

// ═════ Phase 4: PG Change Request (design §2.6) ══════════════════════════════════════════════════════════════
export const CSEC = { request: "Request", revise: "Revise", cancel: "Cancel" };
export const CHG_SECTIONS = Object.values(CSEC);
const CHG_FIELDS = [
  T("Change_Title", CSEC.request, { required: true }), T("Change_Reference", CSEC.request), S("Change_Type", CSEC.request, "PG Change Request Type"),
  R("Target_Activity", CSEC.request, "PG Promotion"), T("Requester_Person", CSEC.request), T("Requester_Name", CSEC.request), DT("Requested_At", CSEC.request),
  S("Apply_Mode", CSEC.request, "PG Apply Mode"), TA("Eligibility_Result", CSEC.request),
  TA("Reason_To_Revise", CSEC.revise), D("New_Start", CSEC.revise), D("New_End", CSEC.revise), R("New_Sub_Type", CSEC.revise, "PG Activity Type"), TA("Line_Changes", CSEC.revise),
  TA("Cancel_Reason", CSEC.cancel),
];
const CP = perms(CHG_SECTIONS), cstep = stepOf(CP);
/** The guard step's condition: M3 (the production integration) is never written in the POC (D125). */
export const CHG_GUARD = eqv("Apply_Mode", "M3");
export function changeRequestSteps() {
  return [
    { stage_code: "CHG.REQ", name: "Request", initiators: ["Trade Marketing", "Approver", "Claims Analyst", "Commercial Finance"], decision: ["Submit"],
      // Every section explicit at the start step, as on every other process (app T4.2: a StartEvent with no field
      // permissions is not proven in this codebase, so the request's fields are made Editable here on purpose).
      field_permissions: CP({ E: [CSEC.request, CSEC.revise, CSEC.cancel] }),
      note: "StartEvent. The app checks eligibility before submit (§2.6: revise window ±change.windowDays, dates-only → level 1 only, same posting class; cancel timing, during-campaign level-2 person, no principal step, no proof or deduction link, one live cancel) and writes Eligibility_Result. Submit → Completed at once; the approvals run in the activity's own graph." },
    cstep({ stage_code: null, name: "Production apply", actor: "Commercial Finance", condition: CHG_GUARD, decision: ["Submit"],
      perm: {},
      note: "Guard step, never entered in the POC (D125): only a production integration (M3) would write Apply_Mode = M3; the app writes M1 or M2. It keeps the proven shape Start → skipped conditional task → End (a process with no task is not proven; the reference change process is the same shape)." }),
    { stage_code: "CHG.DONE", name: "Completed", note: "EndEvent. Whether the change was applied is read from the activity (Revise_Requested / Revision_Round, Activity_Cancelled and its stage)." },
  ];
}
export const CHG_FORM = {
  name: CHG, flowType: "Process",
  description: "Revise or cancel a trade activity (rebase Phase 4). Submit completes at once; approvals run on the activity. Eligibility is checked by the app before submit. Contract: PHASE45-FLOWS.md.",
  from_entity: [], rationale: "Rebase T4.1 (design v2 §2.6): a new process; the published PG Plan Change graph is not reshaped (additive only, D125).",
  fields: CHG_FIELDS,
};

// ═════ Phase 5: PG Trade Agreement (design §2.8) ═════════════════════════════════════════════════════════════
export const ASEC = { agreement: "Agreement", routing: "Routing", record: "Approval Record", principal: "Principal Approval", lifecycle: "Lifecycle", comments: "Comments" };
export const AGR_SECTIONS = Object.values(ASEC);
const AGR_FIELDS = [
  T("Agreement_Title", ASEC.agreement, { required: true }), T("Agreement_Reference", ASEC.agreement), S("Agreement_Kind", ASEC.agreement, "PG Agreement Kind"),
  R("Legal_Entity", ASEC.agreement, "PG Legal Entity"), R("Principal", ASEC.agreement, "PG Principal"), S("Account_Level", ASEC.agreement, "PG Account Level"),
  R("Customer_Account", ASEC.agreement, "PG Retail Partner"), T("Settlement_Account", ASEC.agreement), TA("Sales_Units", ASEC.agreement), R("Routing_Sales_Unit", ASEC.agreement, "PG Sales Unit"),
  R("Brand", ASEC.agreement, "PG Brand"), R("Category", ASEC.agreement, "PG Category"), D("Start_Date", ASEC.agreement), D("End_Date", ASEC.agreement),
  S("Rebate_Base", ASEC.agreement, "PG Rebate Base"), S("VAT_Basis", ASEC.agreement, "PG VAT Basis"), T("Combo_Key", ASEC.agreement), T("Supersedes", ASEC.agreement),
  MU("Level_1_Approver", ASEC.routing), MU("Level_2_Approver", ASEC.routing), S("Principal_Approval_Required", ASEC.routing, YN),
  U("Level_1_Approved_By", ASEC.record), D("Level_1_Approved_On", ASEC.record), U("Level_2_Approved_By", ASEC.record), D("Level_2_Approved_On", ASEC.record), N("Send_Back_Count", ASEC.record),
  S("Principal_Decision", ASEC.principal, "PG Principal Decision"), TA("Principal_Decision_Reason", ASEC.principal),
  S("Terminated", ASEC.lifecycle, YN), D("Terminate_Date", ASEC.lifecycle), S("Superseded", ASEC.lifecycle, YN), T("Superseded_By", ASEC.lifecycle), T("Agreement_Document_Ref", ASEC.lifecycle),
  TA("Remarks", ASEC.comments),
];
const AP = perms(AGR_SECTIONS), astep = stepOf(AP);
const stamp = (n) => [`Level_${n}_Approved_By`, `Level_${n}_Approved_On`, "Send_Back_Count"];
export const PRINCIPAL_RETURN = and(eqv("Principal_Approval_Required", "Yes"), eqv("Principal_Decision", "Dispute"));
export const NOT_SUPERSEDED = not(eqv("Superseded", "Yes"));
export function agreementSteps() {
  return [
    { stage_code: "AGR.DRAFT", name: "Draft", actor: "Commercial Finance", decision: ["Submit"],
      field_permissions: AP({ E: [ASEC.agreement, ASEC.routing, ASEC.comments] }),
      note: "StartEvent (the agreement owner, Commercial Finance). The UI gate checks dates (end ≥ start), at least one term (PG Agreement Term), bands contiguous and non-overlapping, rate ≤ 100. Routing at submit (in the owner's session) writes Level_1_Approver / Level_2_Approver from the stage map positions (Sales Unit Head, Commercial Director) and Principal_Approval_Required (agreement.principalApproval)." },
    astep({ stage_code: "AGR.L1", name: "Approval level 1", assignee_fields: ["Level_1_Approver"], condition: set("Level_1_Approver"), send_back_to: ["Draft"], decision: ["Approve", "Send back"],
      perm: { E: [ASEC.comments], fE: stamp(1) },
      note: "Remarks only plus this level's stamp (Level_1_Approved_By / _On) and Send_Back_Count. No native SLA and no overdue twin (decision 24; D128)." }),
    astep({ stage_code: "AGR.L2", name: "Approval level 2", assignee_fields: ["Level_2_Approver"], condition: set("Level_2_Approver"), send_back_to: ["Approval level 1", "Draft"], decision: ["Approve", "Send back"],
      perm: { E: [ASEC.comments], fE: stamp(2) },
      note: "As level 1, with its own stamp." }),
    astep({ stage_code: "AGR.PRINCIPAL", name: "Principal approval", actor: "Principal", condition: eqv("Principal_Approval_Required", "Yes"), decision: ["Approve", "Dispute"],
      perm: { E: [ASEC.principal, ASEC.comments], H: [ASEC.routing, ASEC.record] },
      note: "Runs when routing wrote Principal_Approval_Required = Yes. The UI filters the Principal queue to the user's own principal. Dispute = Principal_Decision Dispute with a reason → Returned by principal." }),
    astep({ stage_code: "AGR.PRINCIPAL_RET", name: "Returned by principal", assignee_fields: ["_created_by"], condition: PRINCIPAL_RETURN, decision: ["Resubmit"],
      perm: { E: [ASEC.agreement, ASEC.routing, ASEC.comments], fE: ["Send_Back_Count"] },
      note: "Owned by the creator. Resubmit re-runs routing; the goto sends the agreement back to level 1 (the full chain re-runs); the next Principal approval overwrites Principal_Decision." }),
    astep({ stage_code: "AGR.ACTIVE", name: "Active", actor: "Commercial Finance", decision: ["Expire (Deadline Shepherd) / Close"],
      perm: { E: [ASEC.lifecycle, ASEC.comments] },
      note: "On entry (in the session that completed the last approval, M1): Agreement_Document_Ref (F5 terms if any), Next_Accrual_Date per term, a notification, and supersede: every other agreement with the same Combo_Key at Active or Expired gets Superseded = Yes, Superseded_By = this Agreement_Reference and is submitted (Active → Closed, Expired skipped; Expired → Closed). The Rebate Accruer accrues while here. Terminate writes Terminated = Yes and Terminate_Date." }),
    astep({ stage_code: "AGR.EXPIRED", name: "Expired", actor: "Commercial Finance", condition: NOT_SUPERSEDED, decision: ["Close"],
      perm: { E: [ASEC.lifecycle, ASEC.comments] },
      note: "The Deadline Shepherd submits Active at End_Date (or Terminate_Date). The final period still accrues and settles; the owner closes it. Skipped for a superseded agreement." }),
    { stage_code: "AGR.CLOSED", name: "Closed", note: "EndEvent: after the final settlement, by the owner, or superseded." },
  ];
}
export function agreementGotos() {
  return [{ name: "Back to approval level 1 after principal return", after: "Returned by principal", target: "Approval level 1", condition: PRINCIPAL_RETURN, stage_note: "AGR.PRINCIPAL_RET → AGR.L1 (full chain)" }];
}
export const AGR_FORM = {
  name: AGR, flowType: "Process",
  description: "Annual Principal x customer trade agreement (rebase Phase 5): draft, approvals at levels 1-2, optional Principal approval, active, expired, closed. Terms, annexure and accruals are dataforms. Contract: PHASE45-FLOWS.md.",
  from_entity: [], rationale: "Rebase T5.1 (design v2 §2.8): a new process; terms, annexure and accruals are dataforms because process child tables fail over the API (D15).",
  fields: AGR_FIELDS,
};

// ── dataforms ────────────────────────────────────────────────────────────────────────────────────────────────
export const TERM_FORM = {
  name: TERM, flowType: "Form",
  description: "One term (one slab band, or one fixed term) of a trade agreement: element, calc type, band, rate or fixed annual amount, funding, frequency.",
  from_entity: [], rationale: "Rebase T5.1 (design v2 §2.8): one row per term; bands are rows of the same element.",
  fields: [
    T("Term_Title", null, { required: true }), R("Agreement", null, AGR), N("Term_Order", null), R("Element", null, ELEMENT), S("Element_Family", null, "PG Element Family"),
    S("Is_Sales_Based", null, YN), S("Calc_Type", null, "PG Calc Type"), N("Slab_From", null), N("Slab_To", null), N("Rate_Pct", null), N("Fixed_Annual_Amount", null),
    S("Funded_By", null, "PG Funded By"), N("Shared_Principal_Pct", null), S("Frequency", null, "PG Rebate Frequency"), S("Rebate_Base_Override", null, "PG Rebate Base"),
    D("Next_Accrual_Date", null), T("Customer_Scope_Note", null), TA("Remarks", null),
  ],
};
export const ANNEX_FORM = {
  name: ANNEX, flowType: "Form",
  description: "Execution detail per agreement element (annexure): guidelines, fixture size, displays, flyers, duration, region or branch.",
  from_entity: [], rationale: "Rebase T5.1 (design v2 §2.8): the annexure as rows.",
  fields: [
    T("Annexure_Title", null, { required: true }), R("Agreement", null, AGR), R("Term", null, TERM), R("Element", null, ELEMENT), TA("Guidelines", null), T("Fixture_Dimension", null),
    N("Number_Of_Displays", null), N("Number_Of_Flyers", null), T("Duration", null), T("Region_Branch", null), TA("Supplementary_Remarks", null),
  ],
};
export const ELEMENT_FORM = {
  name: ELEMENT, flowType: "Form",
  description: "Agreement element catalogue: family, sales-based or not, slab allowed (sales-based only), default frequency.",
  from_entity: [], rationale: "Rebase T5.1 (design v2 §2.8): the catalogue; customer variants are an element plus the agreement's scope, not new rows.",
  fields: [
    T("Element_Name", null, { required: true }), T("Element_Code", null), S("Family", null, "PG Element Family"), S("Is_Sales_Based", null, YN), S("Slab_Allowed", null, YN),
    S("Default_Frequency", null, "PG Rebate Frequency"), S("Config_Status", null, "PG Config Status"),
  ],
};
export const ACCRUAL_FORM = {
  name: ACCRUAL, flowType: "Form",
  description: "One rebate accrual per agreement x term x period (unique Accrual_Key), written by the Rebate Accruer (Rules). Zero rows kept for the audit trail.",
  from_entity: [], rationale: "Rebase T5.1 (design v2 §2.9): the accrual ledger; the key carries the year so a month never matches across years.",
  fields: [
    T("Accrual_Title", null, { required: true }), T("Accrual_Key", null), R("Agreement", null, AGR), R("Term", null, TERM), T("Period_Key", null), D("Period_Start", null), D("Period_End", null),
    S("Basis", null, "PG Accrual Basis"), N("Sales_Amount", null), N("Rate_Pct", null), N("Amount_Gross", null), N("Amount_Base", null), N("Amount_Tax", null),
    S("Funded_By", null, "PG Funded By"), N("Cofunding_Pct", null), S("Accrual_Status", null, "PG Accrual Status"), R("Settlement", null, REB), DT("Accrued_At", null),
  ],
};

// ═════ Phase 5: PG Rebate Settlement (design §2.9) ═══════════════════════════════════════════════════════════
export const RSEC = { settlement: "Settlement", finance: "Finance", posting: "Posting", comments: "Comments" };
export const REB_SECTIONS = Object.values(RSEC);
const REB_FIELDS = [
  T("Settlement_Title", RSEC.settlement, { required: true }), T("Settlement_Reference", RSEC.settlement), R("Agreement", RSEC.settlement, AGR), R("Principal", RSEC.settlement, "PG Principal"),
  R("Customer_Account", RSEC.settlement, "PG Retail Partner"), R("Legal_Entity", RSEC.settlement, "PG Legal Entity"), T("Period_Key", RSEC.settlement), D("Period_Start", RSEC.settlement), D("Period_End", RSEC.settlement),
  T("Settlement_Key", RSEC.settlement), N("Accrual_Count", RSEC.settlement), N("Total_Gross", RSEC.settlement), N("Total_Base", RSEC.settlement), N("Total_Tax", RSEC.settlement),
  N("Principal_Share", RSEC.settlement), N("Distributor_Share", RSEC.settlement),
  TA("Finance_Comments", RSEC.finance), T("Reviewed_By_Person", RSEC.finance), DT("Reviewed_At", RSEC.finance),
  R("Posting_Set", RSEC.posting, "PG Settlement"), T("ERP_Doc_Numbers", RSEC.posting), DT("Posted_At", RSEC.posting),
  TA("Remarks", RSEC.comments),
];
const RP = perms(REB_SECTIONS), rstep = stepOf(RP);
export function rebateSettlementSteps() {
  return [
    { stage_code: "REB.FIN", name: "Finance review", actor: "Claims Analyst", decision: ["Submit"],
      field_permissions: RP({ E: [RSEC.settlement, RSEC.finance, RSEC.comments], fE: ["Posting_Set"] }),
      note: "StartEvent (D129): the Rebate Accruer creates one per agreement × period (Settlement_Key unique; a duplicate key is refused) in a session holding Claims Analyst (M1), with the accruals linked (PG Rebate Accrual.Settlement, Accrual_Status In settlement). The analyst reviews the split (per accrual row: co-funding 1 for Principal, 0 for Distributor, the shared fraction; the activity posting split with the principal margin), writes the posting set (PG Settlement, Source = Rebate settlement) and its PG Posting Line rows, links Posting_Set and submits." },
    rstep({ stage_code: "REB.POST_APPR", name: "Posting approval", actor: "Commercial Finance", send_back_to: ["Finance review"], decision: ["Approve", "Send back"],
      perm: { E: [RSEC.comments] },
      note: "Person only (D29: no agent approves a posting). The documents are parked on entry (posting set Park_Status Parked, simulated ERP numbers) and posted on approval (posting set Posted, Posted_By_Person = the approver's PG Person id). Send back reverses the parked set; the next entry writes a new attempt." }),
    rstep({ stage_code: "REB.ERP", name: "ERP posting", actor: "Commercial Finance", decision: ["Complete"],
      perm: { E: [RSEC.posting, RSEC.comments] },
      note: "Completed by the Settler watch (M1) when the simulated ERP references return: ERP_Doc_Numbers, Posted_At; the accruals go to Settled." }),
    { stage_code: "REB.DONE", name: "Completed", note: "EndEvent." },
  ];
}
export const REB_FORM = {
  name: REB, flowType: "Process",
  description: "Rebate settlement per agreement x period (rebase Phase 5): finance review, posting approval (a person), ERP posting (simulated), completed. Documents in PG Settlement (PG Posting Set) and PG Posting Line.",
  from_entity: [], rationale: "Rebase T5.1 (design v2 §2.9): a new process harmonised with the activity's posting (parked on entry to posting approval, posted on approval).",
  fields: REB_FIELDS,
};

/** Stage codes ↔ native step names: equal to the app's PG Stage Map rows (app/src/seed/stageMap.ts; AGR.AMEND is not a step). */
export const EXPECTED = {
  [CHG]: { "CHG.REQ": "Request", "CHG.DONE": "Completed" },
  [AGR]: { "AGR.DRAFT": "Draft", "AGR.L1": "Approval level 1", "AGR.L2": "Approval level 2", "AGR.PRINCIPAL": "Principal approval", "AGR.PRINCIPAL_RET": "Returned by principal", "AGR.ACTIVE": "Active", "AGR.EXPIRED": "Expired", "AGR.CLOSED": "Closed" },
  [REB]: { "REB.FIN": "Finance review", "REB.POST_APPR": "Posting approval", "REB.ERP": "ERP posting", "REB.DONE": "Completed" },
};
export const STEPS = { [CHG]: changeRequestSteps, [AGR]: agreementSteps, [REB]: rebateSettlementSteps };
export const GOTOS = { [CHG]: () => [], [AGR]: agreementGotos, [REB]: () => [] };
export const SECTIONS = { [CHG]: CHG_SECTIONS, [AGR]: AGR_SECTIONS, [REB]: REB_SECTIONS };
/** The new flows, in creation order (forms carry their workflow when they are processes). */
export function newForms() {
  const byName = { [CHG]: CHG_FORM, [AGR]: AGR_FORM, [TERM]: TERM_FORM, [ANNEX]: ANNEX_FORM, [ELEMENT]: ELEMENT_FORM, [ACCRUAL]: ACCRUAL_FORM, [REB]: REB_FORM };
  return NEW_FLOW_NAMES.map((n) => {
    const f = structuredClone(byName[n]);
    if (STEPS[n]) f.workflow = { steps: STEPS[n](), gotos: GOTOS[n]() };
    return f;
  });
}

// ── grants (D126, D130; never above Editable; an Editable dataform grant is the engine's Member [Delete], D68) ──
const g = (role, model, level, scope, why) => ({ role, model, level, scope, why });
export const GRANT_ADDS = [
  // Phase 4
  g("Trade Marketing", CHG, "Editable", "my-team", "raises revise and cancel on own activities (initiator of record)"),
  g("Approver", CHG, "Editable", "all", "level approvers of record raise a revise (L1) or a cancel (the during-campaign level-2 person)"),
  g("Claims Analyst", CHG, "Editable", "all", "the finance reviewer of record may raise a cancel"),
  g("Commercial Finance", CHG, "Editable", "all", "the posting approver of record may raise a cancel; the guard step's role"),
  g("Executive", CHG, "ReadOnly", "all", "the finance controller (ACT.CXL_FIN) reads the request"),
  g("Approver", "PG Claim", "Editable", "all", "claimers (directory persons of levels 1-3) act at DED.UNIT_CLAIM: step actors must be members"),
  g("Approver", "PG Claim Line", "ReadOnly", "all", "claimers read the deduction lines they claim"),
  // Phase 5
  g("Commercial Finance", AGR, "Editable", "all", "agreement owner: drafts, holds Active and Expired"),
  g("Approver", AGR, "Editable", "all", "Level_1/2_Approver persons act at AGR.L1 / AGR.L2"),
  g("Principal", AGR, "Editable", "my", "step actor at AGR.PRINCIPAL; the UI filters to the user's own principal"),
  g("Claims Analyst", AGR, "ReadOnly", "all", "Rebate review reads the agreement"),
  g("Executive", AGR, "ReadOnly", "all", "cockpit (rebates accrued)"),
  ...[TERM, ANNEX].flatMap((m) => [
    g("Commercial Finance", m, "Editable", "all", "the agreement builder writes terms and annexure"),
    g("Approver", m, "ReadOnly", "all", "approvers read what they approve"),
    g("Principal", m, "ReadOnly", "my", "the principal reads its agreement; UI filters"),
    g("Claims Analyst", m, "ReadOnly", "all", "Rebate review"),
    g("Executive", m, "ReadOnly", "all", "read"),
  ]),
  ...["Commercial Finance", "Approver", "Claims Analyst", "Executive", "Principal"].map((r) => g(r, ELEMENT, "ReadOnly", "all", "catalogue (seeded, like the configuration dataforms)")),
  g("Claims Analyst", ACCRUAL, "Editable", "all", "the Rebate Accruer writes accruals in the analyst's session; settlement links them"),
  g("Commercial Finance", ACCRUAL, "Editable", "all", "Run accrual now (Agreements and rebates)"),
  g("Principal", ACCRUAL, "ReadOnly", "my", "the principal's rebate statement; UI filters"),
  g("Executive", ACCRUAL, "ReadOnly", "all", "cockpit"),
  g("Claims Analyst", REB, "Editable", "all", "initiator and actor at REB.FIN"),
  g("Commercial Finance", REB, "Editable", "all", "step actor at REB.POST_APPR and REB.ERP"),
  g("Principal", REB, "ReadOnly", "my", "the principal's rebate statement; UI filters"),
  g("Executive", REB, "ReadOnly", "all", "cockpit and money trail"),
];

// ── PG Trade Activity: the dates-only revise gate (app D120; D127) ─────────────────────────────────────────────
/** True while a dates-only revise re-runs approval (Revise_Requested goes back to No at the next ACT.APPROVED). */
export const DATES_REVISE = and(eqv("Revise_Requested", "Yes"), eqv("Revision_Scope", "Dates only"));
export const REVISE_GATE_STEPS = ["ACT.L2", "ACT.L2_OD", "ACT.L3", "ACT.L3_OD", "ACT.L4", "ACT.L4_OD", "ACT.PRINCIPAL"];
/** The clause ANDed onto a gated step: level n runs on a dates-only revise only when no lower level is of record (the
 *  first level of record re-approves, app D120); Principal approval never runs on one. */
export function reviseGate(code) {
  const m = /^ACT\.L([2-4])(_OD)?$/.exec(code);
  if (m) return or(not(DATES_REVISE), and(...Array.from({ length: Number(m[1]) - 1 }, (_, i) => `ISBLANK(Level_${i + 1}_Approver)`)));
  return code === "ACT.PRINCIPAL" ? not(DATES_REVISE) : null;
}
/** The T2.1 condition of a step (rebase-t21-ir.mjs, as live since T2.5) with the gate, if any. */
export function gatedCondition(code) {
  const s = T21.flatSteps(T21.tradeActivitySteps()).find((x) => x.stage_code === code);
  const g = reviseGate(code);
  return g ? and(s.condition, g) : s.condition;
}

// ── PG Trade Activity / PG Deduction: Phase 4 permission audit (D126) ─────────────────────────────────────────
const CANCEL_RAISE = ["Activity_Cancelled", "Cancellation_Reason", "Cancel_Raised_By", "Cancel_Raised_On", "Cancel_Raised_Stage", "Cancel_Phase", "Agreement_Issued", "Cancel_Approver"];
/** The steps where a cancel may be raised: exactly those whose Cancellation section is editable. */
export const CANCEL_RAISE_STEPS = ["ACT.PRINCIPAL_RET", "ACT.APPROVED", "ACT.HOLD", "ACT.EXEC", "ACT.EXEC_LATE"];
const RETRO_CREATE = ["Origin", "Claim_Source", "Deduction", "Statement_Reference", "Statement_Amount", "Deduction_Claim_Amount", "Start_Date", "End_Date", "Activity_Type"];
export const PHASE4_AUDIT = [
  { flow: "PG Promotion", code: "ACT.REQ", edit: RETRO_CREATE, why: "retroactive activity created from a claim: Origin Retroactive, Claim_Source Deduction, the deduction link (fast lane to finance review)" },
  { flow: "PG Promotion", code: "ACT.APPROVED", edit: ["Revise_Requested", "Revision_Round", "Revision_Scope", ...CANCEL_RAISE], why: "revise (flag, round, scope; then submit → goto level 1) and a cancel raised before the start" },
  { flow: "PG Promotion", code: "ACT.L1", edit: ["Start_Date", "End_Date", "Activity_Type", "Activity_Type_Name", "Posting_Class"], why: "the revise's new dates and sub-type, written at level 1 after the goto (not editable at Approved)" },
  ...["ACT.PRINCIPAL_RET", "ACT.HOLD", "ACT.EXEC", "ACT.EXEC_LATE"].map((code) => ({ flow: "PG Promotion", code, edit: CANCEL_RAISE, why: "a cancel raised here (before start, during, after end)" })),
  ...["ACT.CXL_FIN", "ACT.CXL_L3"].map((code) => ({ flow: "PG Promotion", code, edit: ["Activity_Cancelled", "Cancel_Final_Actor"], why: "approve (Cancel_Final_Actor) or reverse (Activity_Cancelled No, send back)" })),
  { flow: "PG Promotion", code: "ACT.CANCELLED", edit: ["Stage_Code"], why: "Stage_Code ACT.CANCELLED, then reject with the reason in the same session" },
  { flow: "PG Claim", code: "DED.MATCH", edit: ["Claim_Route", "Claimers", "Suspected_Sales_Units"], why: "route the remainder to the sales units' claimers" },
  { flow: "PG Claim", code: "DED.UNIT_CLAIM", edit: ["Claimed_Amount", "Force_Submitted", "Classification", "Promotion", "Link_Status", "Linked_At", "Linked_By_Name", "Matched_Amount", "Unmatched_Amount"], why: "the claim: link activities or a retroactive one, the over-claim guard, force-submit after the window" },
  { flow: "PG Claim", code: "DED.CLOSE", edit: ["Close_Outcome", "Close_Note", "Closed_At", "Classification", "Write_off_Amount", "Disputed_Amount"], why: "Dispute / Charge-back / Write-off outcomes; Matched / Partially claimed / Unclaimed" },
  { flow: "PG Claim", code: "DED.WRITEOFF", edit: ["Write_off_Decision_Note", "Write_off_Approved_On"], why: "Commercial Finance approves the write-off" },
];
export function auditPhase4(ir, built) {
  const problems = [];
  const editable = (v) => v === "Editable" || v === "Mandatory";
  const ctx = { "PG Promotion": { blob: built.ta.blob, form: ir.forms.find((f) => f.name === "PG Promotion") }, "PG Claim": { blob: built.ded.blob, form: ir.forms.find((f) => f.name === "PG Claim") } };
  for (const a of PHASE4_AUDIT) {
    const { blob, form } = ctx[a.flow];
    if (!T21.flatSteps(form.workflow.steps).some((s) => s.stage_code === a.code)) { problems.push(`${a.code}: no step`); continue; }
    for (const f of a.edit) {
      if (!form.fields.some((x) => x.id === f)) { problems.push(`${a.code}: audit names unknown field ${f}`); continue; }
      const lv = T31.levelAt(blob, form, a.code, f);
      if (!editable(lv)) problems.push(`${a.code}: ${f} is ${lv} (Phase 4 writes it here: ${a.why})`);
    }
  }
  // a cancel is raised only where the Cancellation section is editable (the app refuses elsewhere and names the step)
  const ta = ctx["PG Promotion"];
  const raisable = T21.flatSteps(ta.form.workflow.steps).filter((s) => s.field_permissions && !["ACT.CXL_FIN", "ACT.CXL_L3"].includes(s.stage_code) && editable(T31.levelAt(ta.blob, ta.form, s.stage_code, "Activity_Cancelled"))).map((s) => s.stage_code);
  if (JSON.stringify(raisable) !== JSON.stringify(CANCEL_RAISE_STEPS)) problems.push(`cancel-raise steps ${raisable.join(", ")} ≠ ${CANCEL_RAISE_STEPS.join(", ")}`);
  return problems;
}

// ── workflow-ext spec per new process (single source: the IR steps) ───────────────────────────────────────────
export function extOf(form) {
  const steps = form.workflow.steps, tasks = steps.slice(1, -1);
  const ext = { assignees: {}, gotos: form.workflow.gotos || [], buttons: { Reject: {}, Withdraw: {} }, sendBack: {} };
  for (const s of tasks) {
    if (s.assignee_fields?.length) ext.assignees[s.name] = s.assignee_fields.map((field) => ({ field }));
    ext.buttons.Reject[s.name] = "Hidden";
    if (s.withdraw_hidden) ext.buttons.Withdraw[s.name] = "Hidden";
    if (s.send_back_to !== undefined) ext.sendBack[s.name] = s.send_back_to;
  }
  return ext;
}

// ── IR patch ─────────────────────────────────────────────────────────────────────────────────────────────────
const asciiJson = (j) => JSON.stringify(j, null, 2).replace(/[\u0080-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const J = (x) => JSON.stringify(x);
export function patchSpec(ir) {
  const changes = [];
  for (const [n, items] of NEW_LISTS) {
    const l = ir.lists.find((x) => x.name === n);
    if (!l) { ir.lists.push({ name: n, items: [...items] }); changes.push(`list + ${n} (${items.length})`); }
    else if (J(l.items) !== J(items)) throw new Error(`list ${n} exists with other items`);
  }
  for (const f of newForms()) {
    const i = ir.forms.findIndex((x) => x.name === f.name);
    if (i < 0) { ir.forms.push(f); changes.push(`+ ${f.flowType === "Process" ? "process" : "dataform"} ${f.name} (${f.fields.length} fields${f.workflow ? `, ${f.workflow.steps.length} steps` : ""})`); }
    else if (J(ir.forms[i]) !== J(f)) { ir.forms[i] = f; changes.push(`${f.name} updated to the T4.1/T5.1 definition`); }
  }
  // the dates-only revise gate on PG Trade Activity (only the 7 conditions change)
  const ta = ir.forms.find((f) => f.name === T21.FLOW);
  for (const code of REVISE_GATE_STEPS) {
    const s = ta.workflow.steps.find((x) => x.stage_code === code);
    const want = gatedCondition(code);
    if (s.condition !== want) { s.condition = want; changes.push(`${T21.FLOW} ${code}: condition + the dates-only revise gate`); }
  }
  for (const x of GRANT_ADDS) {
    const p = ir.permissions.find((y) => y.role === x.role && y.model === x.model);
    if (!p) { ir.permissions.push({ role: x.role, model: x.model, level: x.level, scope: x.scope, intent: `T4.1/T5.1: ${x.why}` }); changes.push(`grant + ${x.role} -> ${x.model} ${x.level} (${x.scope})`); }
    else if (p.level !== x.level || p.scope !== x.scope) throw new Error(`grant ${x.role} -> ${x.model} exists as ${p.level}/${p.scope}`);
  }
  const m = ir.security?.matrix;
  if (m) for (const x of GRANT_ADDS) {
    const ft = ir.forms.find((f) => f.name === x.model)?.flowType;
    m[x.model] ||= { flowType: ft };
    if (!String(m[x.model][x.role] || "").startsWith(x.level)) m[x.model][x.role] = `${x.level} (T4.1/T5.1)`;
  }
  if (ir.workflow_meta?.sections_contract) for (const n of PROCESSES) if (J(ir.workflow_meta.sections_contract[n]) !== J(SECTIONS[n])) ir.workflow_meta.sections_contract[n] = [...SECTIONS[n]];
  if (Array.isArray(ir.workflow_meta?.conditions)) for (const n of PROCESSES) if (!ir.workflow_meta.conditions.some((c) => c.flow === n)) {
    ir.workflow_meta.conditions.push({ flow: n, step: `(all ${n} steps)`, condition: "see runs/promotion-governance/PHASE45-FLOWS.md", why: "rebase T4.1/T5.1: binary AND, NOT(ISBLANK()) on every field assignee, NOT(x = \"Yes\") on flags; applied with the workflow-ext function-category fix" });
  }
  if (!ir.architecture.rebase_t45) {
    ir.architecture.rebase_t45 = {
      date: "2026-10-20",
      summary: "Phase 4: new process PG Change Request (Request → guard → Completed); PG Trade Activity, PG Deduction and PG Activity Line unchanged (Phase 4 audit). Phase 5: new process PG Trade Agreement, dataforms PG Agreement Term / Annexure / Element and PG Rebate Accrual, process PG Rebate Settlement. 11 new lists, new grant rows only.",
      contract: "runs/promotion-governance/PHASE45-FLOWS.md",
      ir: "tooling/kf/rebase-t45-ir.mjs",
      plan: "tooling/kf/apply-rebase-t45.mjs (offline plan + read-only dry run; --apply is the controller's gate step)",
    };
    changes.push("architecture.rebase_t45");
  }
  return changes;
}

// ── build: engine + workflow-ext on every graph ──────────────────────────────────────────────────────────────
export function buildAll(ir) {
  const b = T31.buildAll(ir);
  const procs = {}, extLogs = {};
  for (const n of PROCESSES) {
    const form = ir.forms.find((f) => f.name === n);
    const a = b.artifacts.find((x) => x.id === slugId(n));
    if (!form || !a) continue;
    extLogs[n] = applyExt(a.blob, extOf(form));
    procs[n] = a;
  }
  return { ...b, procs, extLogs };
}

// ── graph checks (built, ext-applied draft; also run on the live draft before the apply PUT) ────────────────
const vals = (b) => Object.values(b).filter((x) => x && typeof x === "object");
export function checkProcessGraph(blob, form) {
  const problems = [];
  const name = form.name;
  const acts = vals(blob).filter((a) => a.Kind === "Activity");
  const byName = new Map(acts.map((a) => [a.Name, a]));
  const steps = form.workflow.steps, tasks = steps.slice(1, -1);
  const fieldsById = new Map(vals(blob).filter((f) => f.Kind === "Field").map((f) => [f.Id, f]));
  const staged = Object.fromEntries(steps.filter((s) => s.stage_code).map((s) => [s.stage_code, s.name]));
  if (J(staged) !== J(EXPECTED[name])) problems.push(`steps ${J(staged)} are not the stage map's rows`);
  // Not steps: GotoTask loops, and the SendBackToInitiator node Kissflow adds itself when send-back is shown (live, 20 Oct)
  const stepActs = acts.filter((a) => a.NodeType !== "GotoTask" && a.NodeType !== "SendBackToInitiator");
  if (stepActs.length !== steps.length) problems.push(`${stepActs.length} step activities for ${steps.length} steps`);
  if (byName.get(steps[0].name)?.NodeType !== "StartEvent") problems.push("first step is not the StartEvent");
  if (byName.get(steps.at(-1).name)?.NodeType !== "EndEvent") problems.push("last step is not the EndEvent");
  if (!tasks.length) problems.push("no task step (a Start → End process is not proven, D125)");
  for (const s of tasks) {
    const a = byName.get(s.name);
    const tag = s.stage_code || s.name;
    if (!a) { problems.push(`${tag}: activity "${s.name}" not built`); continue; }
    if (a.NodeType !== "UserTask") problems.push(`${tag}: NodeType ${a.NodeType}`);
    const ex = blob[(a["Activity::Expression"] || [])[0]];
    if (s.condition) { if (!ex || ex.ExpressionStr !== s.condition || !ex["Expression::Node"]?.length) problems.push(`${tag}: condition not compiled (${s.condition})`); }
    else if (ex) problems.push(`${tag}: unexpected condition ${ex.ExpressionStr}`);
    const res = (a["Activity::Resource"] || []).map((id) => blob[id]).filter(Boolean);
    if (!res.length) problems.push(`${tag}: no assignee`);
    for (const r of res.filter((r) => r.ValueType === "Field" && r.Field !== "_created_by")) {
      const t = fieldsById.get(r.Field)?.Type;
      if (!["User", "MultiUser"].includes(t)) problems.push(`${tag}: assignee field ${r.Field} is ${t}`);
      if (!String(s.condition || "").includes(`NOT(ISBLANK(${r.Field}))`)) problems.push(`${tag}: field assignee ${r.Field} without NOT(ISBLANK(${r.Field})) in the condition (probe P3)`);
    }
    if (s.actor && !res.some((r) => r.ValueType === "AppRole" && r.DisplayValue === s.actor)) problems.push(`${tag}: role ${s.actor} not assigned`);
    for (const f of s.assignee_fields || []) if (!res.some((r) => r.ValueType === "Field" && r.Field === f)) problems.push(`${tag}: field assignee ${f} missing`);
    if ((a["ActivityDefaultSLA::SLA"] || []).length) problems.push(`${tag}: unexpected SLA`);
  }
  // gotos as declared
  const gotos = acts.filter((a) => a.NodeType === "GotoTask");
  if (gotos.length !== (form.workflow.gotos || []).length) problems.push(`${gotos.length} goto(s), ${(form.workflow.gotos || []).length} declared`);
  for (const gt of form.workflow.gotos || []) {
    const a = byName.get(gt.name);
    const ex = a && blob[(a["Activity::Expression"] || [])[0]];
    if (!a || blob[a.Goto]?.Name !== gt.target) problems.push(`goto ${gt.name}: missing or not to ${gt.target}`);
    else if (!ex || ex.ExpressionStr !== gt.condition || !ex["Expression::Node"]?.length) problems.push(`goto ${gt.name}: condition not compiled`);
    else { const pd = blob[a.ProcessDef]["ProcessDef::Activity"]; if (pd[pd.indexOf(a.Id) - 1] !== byName.get(gt.after)?.Id) problems.push(`goto ${gt.name}: not right after ${gt.after}`); }
  }
  for (const n of vals(blob).filter((n) => n.Kind === "Node" && n.Type === "Function" && /^(AND|OR)$/.test(n.Value))) if ((n["Node::Node"] || []).length !== 2) problems.push(`${n.Value} node ${n.Id} has ${(n["Node::Node"] || []).length} arguments`);
  const probe = structuredClone(blob);
  if (fixFunctionCategories(probe) + fixComparisonCategory(probe)) problems.push("function/comparison node(s) not re-homed");
  // buttons: Reject and Withdraw hidden on every task; send back as declared
  const row = blob[blob[blob.Root]?.["Button::Row"]?.[0]];
  const cols = [...(row?.["Row::Column"] || []), ...(row?.["Initiator::Column"] || [])].map((id) => blob[id]).filter(Boolean);
  const perm = (colName, act) => (cols.find((c) => c.Name === colName)?.["Column::Permission"] || []).map((p) => blob[p]).find((p) => p?.Activity === act.Id);
  for (const s of tasks) {
    const a = byName.get(s.name);
    if (!a) continue;
    const tag = s.stage_code || s.name;
    if (perm("Reject", a)?.Permission !== "Hidden") problems.push(`${tag}: Reject must be Hidden`);
    if (perm("Withdraw", a)?.Permission !== "Hidden") problems.push(`${tag}: Withdraw must be Hidden`);
    const sb = perm("Send back", a);
    if (s.send_back_to === "Hidden" && sb?.Permission !== "Hidden") problems.push(`${tag}: Send back must be Hidden`);
    if (Array.isArray(s.send_back_to)) {
      const targets = (sb?.["Permission::SendBackActivity"] || []).map((id) => blob[blob[id]?.Activity]?.Name);
      if (!sb?.IsSendbackEnabled || J([...targets].sort()) !== J([...s.send_back_to].sort())) problems.push(`${tag}: send-back targets ${J(targets)} vs ${J(s.send_back_to)}`);
    }
  }
  // per-step permissions as compiled (by stage code or, for the guard, by name)
  const pOf = (s) => (byName.get(s.name) ? T21.effectivePerms(blob, byName.get(s.name).Id) : {});
  const ed = (s) => Object.entries(pOf(s)).filter(([, v]) => v === "Editable" || v === "Mandatory").map(([k]) => k);
  const hid = (s) => Object.entries(pOf(s)).filter(([, v]) => v === "Hidden").map(([k]) => k);
  if (steps.some((s) => Object.values(s.field_permissions || {}).includes("Mandatory"))) problems.push("a Mandatory permission (D22: unwritable over REST)");
  const S = (code) => steps.find((s) => s.stage_code === code);
  const secOf = (k) => (k.startsWith("§") ? k.slice(1) : form.fields.find((f) => f.id === k)?.section);
  if (name === CHG) {
    const guard = tasks[0];
    if (tasks.length !== 1 || guard.condition !== CHG_GUARD || guard.stage_code) problems.push("PG Change Request: exactly one guard task (no stage code) on Apply_Mode = \"M3\"");
    if (guard && ed(guard).length) problems.push(`guard step edits ${ed(guard).slice(0, 4).join(", ")}`);
  }
  if (name === AGR) {
    for (const code of ["AGR.L1", "AGR.L2"]) { const out = ed(S(code)).filter((k) => ![ASEC.comments, ASEC.record].includes(secOf(k))); if (out.length) problems.push(`${code}: edits beyond Comments and its stamp: ${out.join(", ")}`); }
    for (const k of ["§Routing", "§Approval Record"]) if (!hid(S("AGR.PRINCIPAL")).includes(k)) problems.push(`AGR.PRINCIPAL: ${k.slice(1)} must be Hidden`);
    if (!ed(S("AGR.PRINCIPAL")).includes("§Principal Approval")) problems.push("AGR.PRINCIPAL: Principal Approval not editable");
    for (const code of ["AGR.ACTIVE", "AGR.EXPIRED"]) for (const f of ["Superseded", "Superseded_By", "Terminated", "Terminate_Date"]) if (!ed(S(code)).includes(f)) problems.push(`${code}: ${f} not editable (supersede / terminate)`);
    if (S("AGR.EXPIRED").condition !== NOT_SUPERSEDED) problems.push("AGR.EXPIRED must be skipped for a superseded agreement");
    for (const code of ["AGR.L1", "AGR.L2", "AGR.PRINCIPAL", "AGR.ACTIVE", "AGR.EXPIRED"]) if (ed(S(code)).includes("§Agreement")) problems.push(`${code}: the agreement header is editable after the draft`);
  }
  if (name === REB) {
    const pa = ed(S("REB.POST_APPR")).filter((k) => secOf(k) !== RSEC.comments);
    if (pa.length) problems.push(`REB.POST_APPR edits beyond Comments: ${pa.join(", ")}`);
    if (!ed(S("REB.ERP")).includes("ERP_Doc_Numbers")) problems.push("REB.ERP: ERP_Doc_Numbers not editable");
  }
  for (const i of [...validateBlob({ label: slugId(name), blob }), ...checkHygiene(blob, slugId(name))].filter((i) => i.level === "error")) problems.push(`${i.code}: ${i.msg}`);
  return problems;
}

// ── PHASE45-FLOWS.md (the app team's contract), generated from the IR ──────────────────────────────────────────
export function renderDoc(ir) {
  const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");
  const form = (n) => ir.forms.find((f) => f.name === n);
  const who = (s, i, steps) => (i === 0 ? `initiator: ${s.initiators ? s.initiators.map((r) => `role ${r}`).join(", ") : `role ${s.actor}`}` : i === steps.length - 1 ? "—" : [s.actor ? `role ${s.actor}` : null, ...(s.assignee_fields || []).map((f) => (f === "_created_by" ? "creator (`_created_by`)" : `field \`${f}\``))].filter(Boolean).join(" + "));
  const sb = (s) => (s.send_back_to === undefined ? "—" : s.send_back_to === "Hidden" ? "hidden" : s.send_back_to.join(", "));
  const permSummary = (s, secs) => {
    const e = Object.entries(s.field_permissions || {});
    const ed = e.filter(([k, v]) => v === "Editable" && secs.includes(k)).map(([k]) => k);
    const fld = e.filter(([k, v]) => v === "Editable" && !secs.includes(k)).map(([k]) => k.replace(/ /g, "_"));
    const hd = e.filter(([, v]) => v === "Hidden").map(([k]) => k);
    return [ed.length ? `**Edit:** ${ed.join(", ")}` : null, fld.length ? `**Edit fields:** ${fld.join(", ")}` : null, hd.length ? `**Hidden:** ${hd.join(", ")}` : null].filter(Boolean).join("<br>") || "Read-only";
  };
  const fieldTable = (f) => {
    const out = ["| Section | Field id | Type | List / reference |", "|---|---|---|---|"];
    for (const x of f.fields) out.push(`| ${esc(x.section || "—")} | \`${x.id}\` | ${x.type}${x.required ? " (required)" : ""} | ${esc(x.referredList || x.ref || "")} |`);
    return out;
  };
  const graph = (n) => {
    const f = form(n), steps = f.workflow.steps, secs = SECTIONS[n];
    const out = ["| # | Stage code | Native step | Assignees | Runs when (condition) | Send back to |", "|---|---|---|---|---|---|"];
    steps.forEach((s, i) => out.push(`| ${i + 1} | ${s.stage_code ? `\`${s.stage_code}\`` : "— (guard, not a stage)"} | ${esc(s.name)} | ${esc(who(s, i, steps))} | ${s.condition ? `\`${esc(s.condition)}\`` : i === 0 || i === steps.length - 1 ? "—" : "always"} | ${esc(sb(s))} |`));
    out.push("", "| Stage code | Decisions (UI) | Permissions (sections not listed are ReadOnly) | Note |", "|---|---|---|---|");
    for (const s of steps) out.push(`| ${s.stage_code ? `\`${s.stage_code}\`` : esc(s.name)} | ${esc((s.decision || []).join(" / ") || "—")} | ${s.field_permissions ? esc(permSummary(s, secs)) : "—"} | ${esc(s.note || "")} |`);
    for (const gt of f.workflow.gotos || []) out.push("", `**Goto:** "${gt.name}" right after ${gt.after} → ${gt.target} when \`${esc(gt.condition)}\` (${esc(gt.stage_note)}).`);
    return out;
  };
  const L = [];
  L.push("# Phase 4 and 5 flows — backend contract (rebase T4.1 + T5.1)", "");
  L.push("Generated by `node tooling/kf/rebase-t45-ir.mjs --doc` from `runs/promotion-governance/app-spec.json`. Do not edit by hand; change `tooling/kf/rebase-t45-ir.mjs`, re-run `--write` and `--doc`.", "");
  L.push(`**Status:** authored and validated offline (engine validators, workflow-ext, graph checks, the Phase 4 permission audit, the offline apply plan, a read-only dry run). **Not applied.** The controller applies it at the gate with \`node tooling/kf/apply-rebase-t45.mjs --apply\`. Base: the IR live since T3.5 (${BASE_REF}). Every change is additive: new flows, new lists, new grant rows; no live field, step, list item or grant changes; on PG Trade Activity one clause is ANDed onto 7 step conditions (the dates-only revise gate, a no-op for every item not in a dates-only revise). Decisions D125–D130 (Proposed).`, "");
  L.push("## Flows", "");
  L.push("| IR name = display name | Flow id | Type | Phase | Purpose |", "|---|---|---|---|---|");
  const purpose = { [CHG]: "revise or cancel an activity; submit completes at once", [AGR]: "annual principal × customer agreement", [TERM]: "one term or slab band", [ANNEX]: "execution detail per element", [ELEMENT]: "element catalogue", [ACCRUAL]: "accrual per agreement × term × period", [REB]: "rebate settlement per agreement × period" };
  for (const n of NEW_FLOW_NAMES) L.push(`| ${n} | \`${slugId(n)}\` | ${form(n).flowType === "Process" ? "Process" : "Dataform"} | ${n === CHG ? 4 : 5} | ${purpose[n]} |`);
  L.push(`| PG Trade Activity (PG Promotion) | \`${T21.FLOW_ID}\` | Process | 4 | fields and permissions **unchanged** (Phase 4 writes audited below); **7 step conditions gain the dates-only revise gate** (D127) |`);
  L.push("| PG Deduction (PG Claim) | `PG_Claim_A00` | Process | 4 | **unchanged** (DED.UNIT_CLAIM and DED.WRITEOFF, published in T3.5, come into use) |");
  L.push("| PG Activity Line (PG Promotion Line) | `PG_Promotion_Line_A00` | Dataform | 4 | **unchanged** (D126) |", "");
  L.push("- The app registers the seven new flows in `app/src/services/kissflow/flows.ts` by IR name (the flow id is the engine's; read the real id from the blueprint after the apply).");
  L.push("- Every new field is **optional in Kissflow** except each flow's title; the UI gates the rest (D22: a step-Mandatory field is refused on the REST update route). No field is named `Status` or `Description` (D72): `Accrual_Status`, `Config_Status`.", "");
  L.push("## Phase 4", "");
  L.push("### PG Change Request: steps ↔ stage codes", "");
  L.push("Native names equal `nativeStepName` in the app's PG Stage Map CHG rows. **Buttons:** Reject and Withdraw hidden on the guard step; send back hidden.", "");
  L.push(...graph(CHG), "");
  L.push("### PG Change Request fields", "");
  L.push(...fieldTable(form(CHG)), "");
  L.push("**Design name → field id:** Reason (cancel) = `Cancel_Reason`; Requester = `Requester_Person` (PG Person id) + `Requester_Name` (the creator `_created_by` is the session user; in the one-account demo it is the presenter, D30); Target_Agreement and the Amend agreement type are trimmed (plan). `Eligibility_Result` is a Textarea (the refusal names who may cancel). `Line_Changes` is JSON text: `[{\"line\": <activity line business id>, \"quantity\"?: n, \"discountPct\"?: n, \"amount\"?: n}]` — quantity, discount or amount only, no line added or removed (§2.6).", "");
  L.push("### How a change is applied on the live graph (no backend change; D126, D126)", "");
  L.push("- **Revise (M1):** create the change request (Change_Type Revise, Target_Activity, dates / sub-type / Line_Changes, Eligibility_Result, Apply_Mode M1) and submit it (→ Completed). On the activity at **ACT.APPROVED** write `Revise_Requested = Yes`, `Revision_Round` + 1, `Revision_Scope` (`Dates only` when only dates change; the level 2–4 rules then skip, decision 12) and submit: the goto \"Back to approval level 1 for revision\" re-enters ACT.L1. **The revise gate (D127):** on a dates-only revise only the first level of record re-approves (level n runs only when no lower level is of record) and Principal approval is skipped; any other scope re-runs every level of record and the principal step when it runs (app D120). **At ACT.L1** (Proposal and Classification are editable there, not at Approved) write `Start_Date` / `End_Date` / `Activity_Type` (+ `Activity_Type_Name`, `Posting_Class` unchanged: same posting class only) and apply `Line_Changes` to the Active PG Activity Line rows in place (the L1 co-author grant). The next arrival at Approved writes `Revise_Requested = No`.");
  L.push(`- **Cancel (M2, or M1 when the requester holds the step):** create and submit the change request (Change_Type Cancel, Cancel_Reason). On the activity, at one of **${CANCEL_RAISE_STEPS.join(", ")}** (the only steps whose Cancellation section is editable; elsewhere the app refuses and names the step), write \`Activity_Cancelled = Yes\`, \`Cancellation_Reason\`, \`Cancel_Raised_By\` / \`_On\` / \`_Stage\`, \`Cancel_Phase\` (PG Cancel Timing: Before start, During, After end), \`Agreement_Issued\`, \`Cancel_Approver\` (resolved, §2.4) and submit: the cancel switch drops it into ACT.CXL_FIN (agreement issued and after end) → ACT.CXL_L3 (agreement issued, Cancel_Approver set) → ACT.CANCELLED (Cancel_Final_Actor set; the UI writes Stage_Code ACT.CANCELLED and rejects in the same session with the reason). **Reverse** at CXL_FIN / CXL_L3: \`Activity_Cancelled = No\` and send back.`);
  L.push("- `Cancel_Request` on the activity references the legacy PG Plan Change and stays **blank** (D125): the link is `Target_Activity` on the change request; \"one live cancel\" = no Cancel change request on the activity while `Activity_Cancelled = Yes`.");
  L.push("- **Deduction claim:** at DED.MATCH write `Suspected_Sales_Units`, `Claim_Route = Sales unit`, `Claimers` (MultiUser: the directory persons of the suspected units, positions from `deduction.claimerPositions`), then submit: DED.UNIT_CLAIM runs when `Unmatched_Amount > 0`. The claimer (Approver role, granted here) links activities or proposes a retroactive one, writes `Claimed_Amount` (over-claim guard: total ≤ Statement_Amount), `Classification` (Partially claimed / Unclaimed / Matched) and submits (\"Claim\"). One claim round (the repeat loop is trimmed); the remainder goes to DED.CLOSE with `Close_Outcome` Dispute / Charge-back / Write-off; Write-off adds DED.WRITEOFF (Commercial Finance).");
  L.push("- **Retroactive fast lane:** a new PG Trade Activity with `Origin = Retroactive`, `Claim_Source = Deduction` and the Deduction Link written at ACT.REQ; ACT.APPROVED is skipped (Origin) and the deduction jump skips execution to ACT.FIN.", "");
  L.push("### PG Trade Activity: the dates-only revise gate (D127; app D120)", "");
  L.push(`\`DATES_REVISE\` = \`${esc(DATES_REVISE)}\` (Revise_Requested goes back to No at the next ACT.APPROVED, so the gate is open again after the loop). The clause is ANDed onto the T2.1 condition of each step below; the apply patches exactly these conditions on the live draft (workflow-ext setCondition; every other condition must already equal the IR) and republishes. For every live item today (Revise_Requested blank or No) nothing changes.`, "");
  L.push("| Stage code | Condition (as applied) |", "|---|---|");
  for (const code of REVISE_GATE_STEPS) L.push(`| \`${code}\` | \`${esc(ir.forms.find((f) => f.name === T21.FLOW).workflow.steps.find((x) => x.stage_code === code).condition)}\` |`);
  L.push("");
  L.push("### PG Trade Activity and PG Deduction: Phase 4 permission audit (D126)", "");
  L.push("No field or permission is added to the published graphs. Every Phase 4 write is already permitted at its step (checked on the built blobs by `auditPhase4`):", "");
  L.push("| Flow | Stage code | Must be editable | Why |", "|---|---|---|---|");
  for (const a of PHASE4_AUDIT) L.push(`| ${a.flow === "PG Claim" ? "PG Deduction" : "PG Trade Activity"} | \`${a.code}\` | ${esc(a.edit.join(", "))} | ${esc(a.why)} |`);
  L.push("");
  L.push("## Phase 5", "");
  L.push("### PG Trade Agreement: steps ↔ stage codes", "");
  L.push("Native names equal the app's PG Stage Map AGR rows (AGR.AMEND has no step: amend is trimmed). **Buttons:** Reject and Withdraw hidden on every task; send back only at levels 1 and 2.", "");
  L.push(...graph(AGR), "");
  L.push("### PG Trade Agreement fields", "");
  L.push(...fieldTable(form(AGR)), "");
  L.push("**Design name → field id / trims (D128):** Agreement_No = `Agreement_Reference` (Text, the seedable business id: principal code + customer code + counter; no SequenceNumber); Supersedes / Superseded_By are Text holding the agreement reference (a self-reference is not probed, D71) and `Superseded` (Yes/No) drives the graph; Sales_Units is a Textarea of sales-unit codes (D69), `Routing_Sales_Unit` the single routing unit; Level_1/2_Escalation, native SLAs and the fiscal-year-end policy are trimmed; Principal_Remarks = `Principal_Decision_Reason` (as on the activity). `Combo_Key` = principal + entity + customer or chain, computed by the app (required by the UI gate).", "");
  L.push("### PG Agreement Term", "");
  L.push(...fieldTable(form(TERM)), "");
  L.push("One row per term; a slab is several rows of the same element (bands From inclusive, To exclusive, blank To = no upper limit; contiguous and non-overlapping, Rate_Pct ≤ 100: UI and engine). Slab_Mode is not a field: whole amount at the band rate only (progressive trimmed). `Shared_Principal_Pct` only when Funded_By = Shared. `Next_Accrual_Date` is written on activation and after each accrual. Payout_Condition is trimmed.", "");
  L.push("### PG Agreement Annexure", "");
  L.push(...fieldTable(form(ANNEX)), "");
  L.push("### PG Agreement Element (catalogue)", "");
  L.push(...fieldTable(form(ELEMENT)), "");
  L.push("Seeded rows (read-only for every role). Slab_Allowed only on sales-based rows. `Element_Code` is the seedable business id.", "");
  L.push("### PG Rebate Accrual", "");
  L.push(...fieldTable(form(ACCRUAL)), "");
  L.push("`Accrual_Key` = `<agreement ref>:<term title>:<Period_Key>` (Period_Key YYYY-MM, YYYY-Qn, YYYY-Hn or YYYY); unique by the service (Kissflow has no unique constraint here). Fixed: annual ÷ 12 × months; sales: the whole amount at the band rate if the period's sales fall in [From, To), else 0 (kept). `Cofunding_Pct` 100 Principal, 0 Distributor, Shared_Principal_Pct when shared.", "");
  L.push("### PG Rebate Settlement: steps ↔ stage codes", "");
  L.push("Native names equal the app's PG Stage Map REB rows. **Buttons:** Reject and Withdraw hidden; send back only at Posting approval (→ Finance review).", "");
  L.push(...graph(REB), "");
  L.push("### PG Rebate Settlement fields", "");
  L.push(...fieldTable(form(REB)), "");
  L.push("**Posting (D129):** the posting set is the existing PG Settlement (display name PG Posting Set) with `Source = Rebate settlement`, `Settlement_Route = Posting approval`, `Settlement_Title` = the settlement reference, `Activity` blank, and its PG Posting Line rows; the link is `Posting_Set` on the rebate settlement (no field added to PG Posting Set). Park, post and reverse exactly as for an activity round (PHASE3-FLOWS.md, D67). `Settlement_Key` = `<agreement ref>:<Period_Key>`, unique by the service. The rebate split uses the principal's margin row (PG Principal Margin is unchanged; margin by element is not modelled).", "");
  L.push("## Lists (all new)", "");
  L.push("| List | Items |", "|---|---|");
  for (const [n, items] of NEW_LISTS) L.push(`| ${n} | ${esc(items.join(", "))} |`);
  L.push("", "Existing lists used by new fields: PG Yes No, PG Account Level (Chain, Account), PG Principal Decision (Approve, Dispute), PG Config Status (Active, Retired), PG Cancel Timing (Before start, During, After end; on the activity). No list item uses `%` or `&` (not proven live; D130).", "");
  L.push("## Grants (new rows only)", "");
  L.push("| Role | Model | Level | Scope | Why |", "|---|---|---|---|---|");
  for (const x of GRANT_ADDS) L.push(`| ${x.role} | ${x.model === "PG Claim" ? "PG Claim (PG Deduction)" : x.model} | ${x.level} | ${x.scope} | ${esc(x.why)} |`);
  L.push("", "No grant above Editable. Process Editable = Member [InitiateItems] (raise and act), ReadOnly = Member [View]; dataform Editable = Member [Delete] (the engine's contract, D68: no service deletes), ReadOnly = Viewer. Field-assigned approvers and claimers hold the Approver role (step actors must be members). External roles are filtered to their own principal by the UI.", "");
  L.push("## Apply (controller, gate)", "");
  L.push("1. `node tooling/kf/apply-rebase-t45.mjs` (dry run, read-only GETs): every new name and flow id free account-wide, the 8 roles live, the plan unchanged.");
  L.push("2. `node tooling/kf/apply-rebase-t45.mjs --apply`: lists (create, write, read back) → the seven flows through the engine (apply-ir.mjs guard: no role PUT, no page or app publish; the workflow-ext graph, the text the gen-id remap corrupts and the type of the reference to the live activity process repaired inside the same draft PUT) → per process: read back, ext re-applied if missing, fixStepPerms, explicit publish, PublishedAt after the run start, step-permission read-back → per dataform: read back → PG Trade Activity: the 7 gated conditions on the live draft (backup, PUT, fixStepPerms, publish, PublishedAt, every condition read back equal to the IR) → grants (member batch, audited).");
  L.push("3. App: `kf:blueprint` / flows registration, then `kf:rebase seed-s4` and `seed-s5` (rehearse with `--fake` first).", "");
  L.push("## Smoke tests right after the publish (before seeding)", "");
  L.push("- A `[TEST]` change request: create + submit → **Completed** at once (the guard step skipped: Apply_Mode M1).");
  L.push("- A `[TEST]` activity routed with levels 1 and 2 of record, at Approved: Revise_Requested = Yes, Revision_Scope = Dates only, submit → level 1 → approve → **Approved** (level 2 and Principal approval skipped); write Revise_Requested = No. Then a revise with Revision_Scope = Amount → level 1 → level 2 → Approved.");
  L.push("- A `[TEST]` agreement with Level_1_Approver and Level_2_Approver set, Principal_Approval_Required blank: Draft → level 1 → level 2 → **Active** (principal steps skipped) → submit → Expired → submit → Closed. A second with Principal_Approval_Required = Yes and a Dispute: Principal approval → Returned by principal → goto → level 1. A third superseded at Active: submit → **Closed** (Expired skipped).");
  L.push("- A `[TEST]` rebate settlement: Finance review → Posting approval → send back → Finance review → Posting approval → ERP posting → Completed.");
  L.push("- Reject refused over REST on every task (Hidden, P7); the `NOT(ISBLANK())` and `NOT(x = \"Yes\")` conditions submit without 01088 (function categories re-homed). Title test items `[TEST]` so services leave them out.", "");
  return L.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ir = JSON.parse(readFileSync(SPEC, "utf8"));
  const changes = patchSpec(ir);
  console.log(`${changes.length} change(s)`);
  for (const c of changes.slice(0, 80)) console.log("  " + c);
  if (changes.length > 80) console.log(`  … ${changes.length - 80} more`);
  if (process.argv.includes("--write") && changes.length) { writeFileSync(SPEC, asciiJson(ir) + "\n"); console.log(`written ${SPEC.replace(ROOT + "/", "")}`); }
  const cur = () => JSON.parse(readFileSync(SPEC, "utf8"));
  if (process.argv.includes("--check")) {
    const next = cur();
    if (patchSpec(structuredClone(next)).length) { console.error("app-spec.json is not patched yet: run --write first"); process.exit(1); }
    const b = buildAll(next);
    let n = 0;
    for (const p of PROCESSES) { const pr = checkProcessGraph(b.procs[p].blob, next.forms.find((f) => f.name === p)); n += pr.length; console.log(`${p} graph checks: ${pr.length} problem(s)`); pr.forEach((x) => console.log("  " + x)); }
    const taGraph = T21.checkGraph(b.ta.blob, next.forms.find((f) => f.name === T21.FLOW));
    n += taGraph.length; console.log(`PG Trade Activity graph checks (T2.1, with the revise gate): ${taGraph.length} problem(s)`); taGraph.forEach((x) => console.log("  " + x));
    const audit = auditPhase4(next, b);
    console.log(`Phase 4 permission audit (${PHASE4_AUDIT.length} steps): ${audit.length} problem(s)`); audit.forEach((x) => console.log("  " + x));
    if (n + audit.length) process.exit(1);
  }
  if (process.argv.includes("--doc")) {
    const c = cur();
    if (patchSpec(structuredClone(c)).length) { console.error("app-spec.json is not patched yet: run --write first"); process.exit(1); }
    writeFileSync(DOC, renderDoc(c) + "\n");
    console.log(`written ${DOC.replace(ROOT + "/", "")}`);
  }
}
