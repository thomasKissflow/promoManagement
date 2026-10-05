#!/usr/bin/env node
// Rebase T3.1 (plan 2026-10-05 phase 3; design v2 §2.7, §2.10, §3.8, §9.1; checklist rebase-phase-3 T3.1-01…12; decisions
// D53–D67 Proposed, D68–D72 Proposed here): the Phase 3 backend IR, offline. This file is the single source for what T3.1
// changes in runs/promotion-governance/app-spec.json:
//   • PG Claim → display name "PG Deduction" (IR name and flow id PG_Claim_A00 kept). Fields appended in four new sections
//     (Statement, Matching, Sales Unit Claim, Close; all optional, UI gates), the legacy fields kept; Promotion and
//     Retail_Partner become optional (a deduction is linked to an activity only after matching; the intake gate asks
//     for a customer account OR a settlement account). The legacy graph (Intake → Validation → Write-off Approval →
//     Settlement → Closed) is REPLACED by the deduction graph through the retire procedure (D53): Intake (DED.INTAKE),
//     Matching (DED.MATCH), Sales unit review and claim (DED.UNIT_CLAIM, Phase 4, unused), Close (DED.CLOSE), Write-off
//     approval (DED.WRITEOFF, Phase 4 outcome, unused), Completed (DED.DONE). DED.CLASSIFY is computed, not a step.
//   • PG Claim Line: match status, reason, duplicate-of line and brand appended.
//   • PG Claim Document: PG Intake Channel += Statement, Portal claim (append-only list change; no field change).
//   • PG Settlement → display name "PG Posting Set": posting round fields appended; Claim becomes optional (a posting set
//     belongs to an activity round, not to a claim).
//   • PG Posting Line: NEW dataform (one row per posting document).
//   • PG Dispute (board): routing fields wired to PG Dispute Route appended.
//   • PG Trade Activity (the PUBLISHED graph): untouched. T3.1-02 audits every finance and proof step's permissions
//     against what Phase 3 writes; the audit found nothing missing, so TA_PERMISSION_ADDITIONS is empty and the graph is
//     not republished (additive-only proven by --check against the T2.5 IR).
//   • grants: exactly the D66 additions, no level above Editable (an Editable dataform grant is the engine's Member
//     [Delete] contract, like every existing Editable dataform grant: D68).
// What the engine cannot author on the deduction graph (the Claimers field assignee, Reject / Withdraw hidden, send-back
// targets, function categories) is derived from the IR steps by extOfDeduction() and applied with tooling/kf/
// workflow-ext.mjs (applyExt). Generic content only.
//
// usage  node tooling/kf/rebase-t31-ir.mjs            print what --write would change (no file written)
//        node tooling/kf/rebase-t31-ir.mjs --write    patch app-spec.json in place (idempotent)
//        node tooling/kf/rebase-t31-ir.mjs --check    additive check of PG Trade Activity against the T2.5 IR, the
//                                                    T3.1-02 permission audit and the deduction graph checks (exit 1 on any problem)
//        node tooling/kf/rebase-t31-ir.mjs --doc      (re)write runs/promotion-governance/PHASE3-FLOWS.md
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";
import { applyExt, fixFunctionCategories } from "./workflow-ext.mjs";
import { fixComparisonCategory } from "./patch-comparisons.mjs";
import { entityDiff } from "./apply-rebase-t21.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SPEC = join(ROOT, "runs/promotion-governance/app-spec.json");
export const DOC = join(ROOT, "runs/promotion-governance/PHASE3-FLOWS.md");
const { validateBlob, checkHygiene } = await import(join(ROOT, "engine", "validators.mjs"));

export const APP_ID = T21.APP_ID;
/** The IR as applied live by T2.5 (46b3bdc: the T2.1 IR with its review fixes, published on 5 Oct). */
export const T25_REF = "46b3bdc";
export const CLAIM = "PG Claim", CLAIM_LINE = "PG Claim Line", CLAIM_DOC = "PG Claim Document", SETTLEMENT = "PG Settlement";
export const POSTING_LINE = "PG Posting Line", DISPUTE = "PG Dispute";
export const { slugId, nameOf } = T21;
export const CLAIM_ID = slugId(CLAIM), POSTING_LINE_ID = slugId(POSTING_LINE), SETTLEMENT_ID = slugId(SETTLEMENT);
export const DISPLAY = { [CLAIM]: "PG Deduction", [SETTLEMENT]: "PG Posting Set" };
/** Flows whose blob T3.1 changes (the trade activity and its line are NOT among them). */
export const TOUCHED = [CLAIM, CLAIM_LINE, SETTLEMENT, DISPUTE];

// ── lists ──────────────────────────────────────────────────────────────────────────────────────────────────
export const NEW_LISTS = [
  ["PG Deduction Channel", ["Statement deduction", "Portal claim", "Email", "Manual", "WhatsApp"]], // checklist T3.1-04; app DEDUCTION_LIST_VALUES.channel
  ["PG Deduction Classification", ["Matched", "Partially matched", "Unmatched", "Partially claimed", "Unclaimed"]],
  ["PG Close Outcome", ["Dispute", "Charge-back", "Write-off"]],
  ["PG Claim Route", ["Sales unit", "Close"]],
  ["PG Link Status", ["Proposed", "Applied", "Blocked"]],
  ["PG Match Status", ["Matched", "Duplicate", "Unmatched"]],
  ["PG Posting Source", ["Activity", "Rebate settlement"]],
  ["PG Park Status", ["Not parked", "Parked", "Posted", "Reversed", "Failed"]],
  ["PG Posting Document", ["Customer credit note", "Principal debit note", "Fund draw", "Distributor share", "Margin adjustment"]],
];
export const LIST_APPENDS = {
  "PG Intake Channel": ["Statement", "Portal claim"], // design §2.10 (PG Claim Document; the deduction has its own list)
  "PG Settlement Route": ["Posting approval"], // Settlement_Route is required on the posting set: Phase 3 rounds carry this value
};

// ── field helpers (same shapes as rebase-t21-ir.mjs) ──────────────────────────────────────────────────────
const F = (type) => (id, section, x = {}) => ({ id, name: nameOf(id), type, ...(section ? { section } : {}), ...x });
const T = F("Text"), TA = F("Textarea"), N = F("Number"), D = F("Date"), DT = F("DateTime"), MU = F("MultiUser");
const S = (id, section, list) => ({ ...F("Select")(id, section), referredList: list });
const MS = (id, section, list) => ({ ...F("Multiselect")(id, section), referredList: list });
const LOOKUP = {
  "PG Principal": [{ name: "Principal Name", id: "Principal_Name", type: "Text" }],
  "PG Claim Document": [{ name: "Document Title", id: "Document_Title", type: "Text" }],
  "PG Promotion": [{ name: "Promotion Title", id: "Promotion_Title", type: "Text" }, { name: "Promotion Reference", id: "Promotion_Reference", type: "Text" }],
  "PG Promotion Line": [{ name: "Line Title", id: "Line_Title", type: "Text" }],
  "PG Settlement": [{ name: "Settlement Title", id: "Settlement_Title", type: "Text" }, { name: "Credit Note Reference", id: "Credit_Note_Reference", type: "Text" }],
  "PG Legal Entity": [{ name: "Entity Name", id: "Entity_Name", type: "Text" }],
  "PG Brand": [{ name: "Brand Name", id: "Brand_Name", type: "Text" }],
  "PG Dispute Route": [{ name: "Route Name", id: "Route_Name", type: "Text" }],
};
const R = (id, section, ref) => ({ ...F("Reference")(id, section), ref, lookup: LOOKUP[ref] });
const YN = "PG Yes No";

// ── PG Claim → PG Deduction ────────────────────────────────────────────────────────────────────────────────
export const DSEC = { intake: "Intake", validation: "Validation", writeoff: "Write-off Decision", settlement: "Settlement", statement: "Statement", matching: "Matching", unit: "Sales Unit Claim", close: "Close" };
export const DED_SECTIONS = Object.values(DSEC);
export const FIELD_ADDS = {
  [CLAIM]: [
    // statement and intake channel (design §2.7 Fields; Customer_Account = the existing Retail_Partner)
    S("Intake_Channel", DSEC.statement, "PG Deduction Channel"), T("Settlement_Account", DSEC.statement), T("Statement_Reference", DSEC.statement), N("Statement_Amount", DSEC.statement),
    D("Statement_Date", DSEC.statement), TA("Deduction_Description", DSEC.statement), R("Principal", DSEC.statement, "PG Principal"), R("Claim_Document", DSEC.statement, "PG Claim Document"),
    T("Supporting_Document_Ref", DSEC.statement), S("Pre_Rebase", DSEC.statement, YN),
    // matching, classification and the activity link (Promotion is the linked activity; Duplicate_Amount exists in Validation)
    N("Matched_Amount", DSEC.matching), N("Unmatched_Amount", DSEC.matching), S("Classification", DSEC.matching, "PG Deduction Classification"),
    S("Link_Status", DSEC.matching, "PG Link Status"), DT("Linked_At", DSEC.matching), T("Linked_By_Name", DSEC.matching), TA("Match_Note", DSEC.matching),
    // sales-unit claiming (Phase 4: present, never written in Phase 3)
    TA("Suspected_Sales_Units", DSEC.unit), S("Claim_Route", DSEC.unit, "PG Claim Route"), MU("Claimers", DSEC.unit), N("Claimed_Amount", DSEC.unit), S("Force_Submitted", DSEC.unit, YN),
    // close the remainder
    MS("Close_Outcome", DSEC.close, "PG Close Outcome"), TA("Close_Note", DSEC.close), DT("Closed_At", DSEC.close),
  ],
  [CLAIM_LINE]: [
    S("Match_Status", null, "PG Match Status"), T("Match_Reason", null), T("Duplicate_Of_Line", null), R("Brand", null, "PG Brand"),
  ],
  [SETTLEMENT]: [
    S("Source", null, "PG Posting Source"), R("Activity", null, "PG Promotion"), N("Round", null), N("Attempt", null), R("Legal_Entity", null, "PG Legal Entity"), T("Currency", null),
    N("Total_Gross", null), N("Total_Base", null), N("Total_Tax", null), S("Recovery_Method", null, "PG Recovery Method"), S("Fund_Check", null, "PG Fund Check"),
    S("Park_Status", null, "PG Park Status"), DT("Parked_At", null), T("ERP_Doc_Numbers", null), S("Pre_Rebase", null, YN), DT("Reversed_At", null), T("Posted_By_Person", null),
  ],
  [DISPUTE]: [
    R("Route", null, "PG Dispute Route"), S("Route_To", null, "PG Dispute Route Target"), S("Requires_Extra_Approval", null, YN), MU("Dispute_Owner", null), S("Dispute_Category", null, "PG Dispute Category"),
    T("Owner_Person_Ids", null), T("Owner_Role", null), TA("Owner_Note", null),
  ],
};
/** The only edits to live fields: required → optional (design §2.7 intake gate; §2.10 posting set of an activity). */
export const FIELD_CHANGES = {
  [CLAIM]: { Promotion: { required: false }, Retail_Partner: { required: false } },
  [SETTLEMENT]: { Claim: { required: false } },
};
/** Engine blob property per IR change (planReplace / mergeAppend allow exactly these). */
export const BLOB_FIELD_CHANGES = { [CLAIM]: { Promotion: { Required: undefined }, Retail_Partner: { Required: undefined } }, [SETTLEMENT]: { Claim: { Required: undefined } } };

// ── PG Posting Line (new dataform, design §2.10) ───────────────────────────────────────────────────────────
export const POSTING_LINE_FORM = {
  name: POSTING_LINE, flowType: "Form",
  description: "One posting document of a posting set (PG Settlement, display name PG Posting Set): customer credit note, principal debit note or fund draw, distributor share, margin adjustment. Simulated ERP.",
  from_entity: [], rationale: "Rebase T3.1 (design v2 §2.1 row 9, §2.10): the 4-document posting split as one row per document; a dataform because process child tables fail over the API (D15).",
  fields: [
    T("Posting_Line_Title", null, { required: true }), R("Posting_Set", null, "PG Settlement"), N("Line_Order", null), S("Document", null, "PG Posting Document"),
    T("Doc_Type", null), T("Posting_Key", null), T("Tax_Code", null), S("Tax_Calculated", null, YN), T("Account", null),
    N("Amount_Base", null), N("Tax_Amount", null), N("Amount_Gross", null), R("Activity_Line", null, "PG Promotion Line"), T("ERP_Doc_No", null), S("Posting_Status", null, "PG Park Status"),
  ],
};

// ── grants (D66; level raises and new rows; scope as the model's neighbours; never Delete) ─────────────────
export const GRANT_CHANGES = [
  { role: "Claims Analyst", model: "PG Promotion Line", level: "Editable", why: "the deduction link and finance review write line claims on PG Activity Line (D66)" },
  { role: "Commercial Finance", model: SETTLEMENT, level: "Editable", why: "posting approval parks and posts the posting set (D66)" },
];
export const GRANT_ADDS = [
  { role: "Principal", model: SETTLEMENT, level: "ReadOnly", scope: "my", why: "principal read on postings (design §9.1; UI filters to the user's own principal) (D66)" },
  { role: "Claims Analyst", model: POSTING_LINE, level: "Editable", scope: "all", why: "finance review writes the posting split (D66)" },
  { role: "Commercial Finance", model: POSTING_LINE, level: "Editable", scope: "all", why: "posting approval posts the documents (D66)" },
  { role: "Trade Marketing", model: POSTING_LINE, level: "ReadOnly", scope: "my-team", why: "Money trail (D66)" },
  { role: "Executive", model: POSTING_LINE, level: "ReadOnly", scope: "all", why: "Money trail (D66)" },
  { role: "Principal", model: POSTING_LINE, level: "ReadOnly", scope: "my", why: "principal read on postings; UI filters (D66)" },
  { role: "Retail Partner", model: POSTING_LINE, level: "ReadOnly", scope: "my", why: "the customer's own credit notes; UI filters (D66)" },
];

// ── the deduction graph ────────────────────────────────────────────────────────────────────────────────────
const and = (...xs) => (xs.length === 1 ? xs[0] : `AND(${xs[0]}, ${and(...xs.slice(1))})`);
const or = (...xs) => (xs.length === 1 ? xs[0] : `OR(${xs[0]}, ${or(...xs.slice(1))})`);
const eqv = (f, v) => `${f} = "${v}"`;
const set = (f) => `NOT(ISBLANK(${f}))`;
const has = (f, v) => `HAS(${f}, "${v}")`;
export const REMAINDER = "Unmatched_Amount > 0";
/** Per-step permissions on PG Claim: every section explicit (ReadOnly unless listed), then field overrides by NAME. */
function DP({ E = [], fE = [] } = {}) {
  const out = {};
  for (const s of DED_SECTIONS) out[s] = E.includes(s) ? "Editable" : "ReadOnly";
  for (const f of fE) out[nameOf(f)] = "Editable";
  return out;
}
const dstep = ({ perm, ...x }) => ({ send_back_to: "Hidden", withdraw_hidden: true, ...x, field_permissions: DP(perm) });
export function deductionSteps() {
  return [
    dstep({ stage_code: "DED.INTAKE", name: "Intake", actor: "Claims Analyst", decision: ["Submit"], send_back_to: undefined, withdraw_hidden: undefined,
      perm: { E: [DSEC.intake, DSEC.statement] },
      note: "StartEvent. Statement deduction (the analyst uploads a statement), Portal claim (the Retail Partner uploads a PG Claim Document; Claim Intake creates the deduction in the analyst's session, M1), Email or WhatsApp (simulated), Manual. The UI gate requires Retail_Partner (customer account) or Settlement_Account. Claim lines are PG Claim Line rows (dataform)." }),
    dstep({ stage_code: "DED.MATCH", name: "Matching", actor: "Claims Analyst", decision: ["Submit"],
      perm: { E: [DSEC.matching, DSEC.validation], fE: ["Promotion", "Suspected_Sales_Units", "Claim_Route", "Claimers"] },
      note: "Lines matched to activity lines (account, stage, period, brand, invoice no., amount; checklist §3.1): Match_Status Matched / Duplicate / Unmatched on PG Claim Line. Writes Matched_Amount, Duplicate_Amount, Unmatched_Amount and Classification (DED.CLASSIFY, computed: Matched / Partially matched / Unmatched in Phase 3). The link to an activity (Promotion, Link_Status, Linked_At) is recorded here; the activity's own move to finance review happens on PG Trade Activity (M1 in the one-account demo, M2 contract otherwise, D30). Phase 4 writes Claim_Route / Claimers here; Phase 3 never does." }),
    dstep({ stage_code: "DED.UNIT_CLAIM", name: "Sales unit review and claim", assignee_fields: ["Claimers"], decision: ["Claim"],
      condition: and(REMAINDER, and(eqv("Claim_Route", "Sales unit"), set("Claimers"))),
      perm: { E: [DSEC.unit], fE: ["Matched_Amount", "Unmatched_Amount", "Classification", "Promotion", "Link_Status", "Linked_At", "Linked_By_Name"] },
      note: "Phase 4, unused in Phase 3: only Phase 4 services write Claim_Route = \"Sales unit\" (D58), so a remainder goes straight to Close. Claimers (MultiUser) are the directory persons covering the suspected sales units. No native SLA: the Deadline Shepherd force-submits after deduction.claimWindowDays (Force_Submitted = Yes). The partial-claim loop (design §2.7 step 3) is a Phase 4 goto, added then (D70)." }),
    dstep({ stage_code: "DED.CLOSE", name: "Close", actor: "Claims Analyst", decision: ["Close"],
      condition: or(REMAINDER, "Duplicate_Amount > 0"),
      perm: { E: [DSEC.close, DSEC.settlement], fE: ["Classification", "Disputed_Amount", "Write_off_Amount"] },
      note: "Runs when an unmatched remainder or a duplicate exists. Each remainder line gets an outcome; Phase 3 uses Dispute only (opens a PG Dispute card with the letter); Charge-back and Write-off are Phase 4 list values." }),
    dstep({ stage_code: "DED.WRITEOFF", name: "Write-off approval", actor: "Commercial Finance", decision: ["Approve", "Send back"], send_back_to: ["Close"],
      condition: has("Close_Outcome", "Write-off"),
      perm: { E: [DSEC.writeoff] },
      note: "Phase 4 outcome, unused in Phase 3 (no Phase 3 service writes Write-off into Close_Outcome). Second key (BR8): Commercial Finance; Send back returns to Close." }),
    { stage_code: "DED.DONE", name: "Completed", note: "EndEvent. Linked activities already carry the deduction data (Deduction, Statement_Reference, Statement_Amount, Deduction_Claim_Amount)." },
  ];
}
/** Stage codes ↔ native step names: equal to the app's PG Stage Map DED rows (app/src/seed/stageMap.ts); DED.CLASSIFY is computed. */
export const EXPECTED_DED = { "DED.INTAKE": "Intake", "DED.MATCH": "Matching", "DED.UNIT_CLAIM": "Sales unit review and claim", "DED.CLOSE": "Close", "DED.WRITEOFF": "Write-off approval", "DED.DONE": "Completed" };
export const PHASE4_STEPS = new Set(["DED.UNIT_CLAIM", "DED.WRITEOFF"]);

/** The workflow-ext spec for the deduction graph (single source: the IR steps). */
export function extOfDeduction(form) {
  const steps = form.workflow.steps;
  const tasks = steps.slice(1, -1);
  const ext = { assignees: {}, gotos: form.workflow.gotos || [], buttons: { Reject: {}, Withdraw: {} }, sendBack: {} };
  for (const s of tasks) {
    if (s.assignee_fields?.length) ext.assignees[s.name] = s.assignee_fields.map((field) => ({ field }));
    ext.buttons.Reject[s.name] = "Hidden";
    if (s.withdraw_hidden) ext.buttons.Withdraw[s.name] = "Hidden";
    if (s.send_back_to !== undefined) ext.sendBack[s.name] = s.send_back_to;
  }
  return ext;
}

// ── PG Trade Activity: T3.1-02 audit (Phase 3 writes per step) ─────────────────────────────────────────────
/** Permission additions on the published graph. Empty: the audit below found every Phase 3 write already permitted. */
export const TA_PERMISSION_ADDITIONS = {};
const CLAIM_TOTALS = ["Claim_Total_Gross", "Claim_Base", "Claim_Tax"];
const FIN_FIELDS = ["Cofunding_Initial", "Posting_Set", "Fund_Check", "Fund_Available_At_Check", "Recovery_Method", "Margin_Pct", "Principal_Origin", "Principal_Tax_Calculated", "Finance_Decision", "Finance_Comments", "Comments_For_Principal", ...CLAIM_TOTALS];
const DEDUCTION_LINK = ["Claim_Source", "Deduction", "Statement_Reference", "Statement_Amount", "Deduction_Claim_Amount", "Deduction_Proof_Ref", "Deduction_Invoice_No", "Deduction_Contract_No"];
export const TA_AUDIT = [
  { code: "ACT.EXEC", edit: ["Stores_Verified", "Evidence_Coverage_Pct", ...DEDUCTION_LINK, ...CLAIM_TOTALS, "Proof_Due_Date", "Proof_Overdue", "Remarks"], why: "line claims, header totals, deduction link (D63), Proof_Due_Date set right after entry, the Deadline Shepherd's Proof_Overdue" },
  { code: "ACT.EXEC_LATE", edit: ["Stores_Verified", ...DEDUCTION_LINK, ...CLAIM_TOTALS, "Remarks"], why: "as Execution; the claim cap applies" },
  { code: "ACT.HOLD", edit: [...DEDUCTION_LINK, "Proof_Due_Date"], why: "a deduction may link while on hold (D63)" },
  { code: "ACT.APPROVED", edit: [...DEDUCTION_LINK, "Proof_Due_Date"], why: "a deduction may link at Approved (D63)" },
  { code: "ACT.FIN", edit: [...FIN_FIELDS, ...DEDUCTION_LINK, "Settled_Amount", "Remarks"], why: "finance review: decision, co-funding snapshot, posting-set link, fund check and recovery (checklist §3.2–3.4)" },
  { code: "ACT.FIN_PROOF", edit: ["Stores_Verified", "Evidence_Coverage_Pct", ...CLAIM_TOTALS, "Remarks"], why: "proof rework per line" },
  { code: "ACT.FIN_MD", edit: ["Principal", "Retail_Partner", "Legal_Entity", "Activity_Type", "Principal_Cofunding_Pct", "Planned_Spend", "Remarks"], why: "master data rework (header sections)" },
  { code: "ACT.FIN_RET", edit: ["Principal_Cofunding_Pct", ...CLAIM_TOTALS, "Reapproval_R3_Required", "Reapproval_R4_Required", "Principal_Acceptance_Required", "Remarks"], why: "claim or co-funding change; the R3/R4 flags" },
  ...[1, 2, 3, 4].map((n) => ({ code: `ACT.R${n}`, edit: ["Remarks", "Send_Back_Count"], why: "re-approval: Remarks only" })),
  { code: "ACT.POST_APPR", readOnly: true, why: "posting approval is read-only for every section (ERP_Status is written at ACT.ERP right after entry)" },
  { code: "ACT.ERP", edit: ["ERP_Status", "Posting_Set", "Principal_Acceptance_Required", "Dispute_Approver", "Dispute_Extra_Approver", "Settled_Amount", "Remarks"], why: "ERP references, acceptance flag, dispute approvers resolved before the principal can dispute" },
  { code: "ACT.P_ACCEPT", edit: ["Principal_Acceptance", "Dispute_Reason", "Dispute_Route_To", "Requires_Extra_Approval", "Dispute_SLA_Days", "Remarks"], hidden: ["Margin_Pct", "Recovery_Method", "Fund_Check", "Fund_Available_At_Check", "Finance_Comments", "Dispute_Approver", "Dispute_Extra_Approver", "Deduction", "Routing_JSON"], readOnlyFields: ["Dispute_Response"], why: "accept or dispute with the route copied; finance internals hidden from the principal" },
  ...["ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA"].map((code) => ({ code, edit: ["Dispute_Response", "Remarks"], why: "the review writes Dispute_Response" })),
  { code: "ACT.REVIEW", edit: ["Actual_Spend", "Reviewed_On", "Next_Cycle_Draft_Id", "Remarks"], why: "review incl. the next-cycle draft link" },
];
/** Effective level of a field at a step: its own override, else its section's level, else ReadOnly. */
export function levelAt(blob, form, code, fieldId) {
  const s = T21.flatSteps(form.workflow.steps).find((x) => x.stage_code === code);
  const act = Object.values(blob).find((a) => a?.Kind === "Activity" && a.Name === s?.name);
  if (!act) return undefined;
  const p = T21.effectivePerms(blob, act.Id);
  if (p[fieldId]) return p[fieldId];
  const sec = form.fields.find((f) => f.id === fieldId)?.section;
  return (sec && p[`§${sec}`]) || "ReadOnly";
}
export function auditTaPermissions(blob, form) {
  const problems = [];
  const editable = (v) => v === "Editable" || v === "Mandatory";
  for (const a of TA_AUDIT) {
    const s = T21.flatSteps(form.workflow.steps).find((x) => x.stage_code === a.code);
    if (!s) { problems.push(`${a.code}: no step`); continue; }
    for (const f of a.edit || []) {
      if (!form.fields.some((x) => x.id === f)) { problems.push(`${a.code}: audit names unknown field ${f}`); continue; }
      if (!editable(levelAt(blob, form, a.code, f))) problems.push(`${a.code}: ${f} is ${levelAt(blob, form, a.code, f)} (Phase 3 writes it here: ${a.why})`);
    }
    for (const f of a.hidden || []) if (levelAt(blob, form, a.code, f) !== "Hidden") problems.push(`${a.code}: ${f} must be Hidden (${levelAt(blob, form, a.code, f)})`);
    for (const f of a.readOnlyFields || []) if (levelAt(blob, form, a.code, f) !== "ReadOnly") problems.push(`${a.code}: ${f} must be ReadOnly`);
    if (a.readOnly) {
      const act = Object.values(blob).find((x) => x?.Kind === "Activity" && x.Name === s.name);
      const ed = Object.entries(T21.effectivePerms(blob, act.Id)).filter(([, v]) => editable(v)).map(([k]) => k);
      if (ed.length) problems.push(`${a.code}: must be read-only, edits ${ed.slice(0, 5).join(", ")}`);
    }
  }
  return problems;
}

/** T3.1-01: the published PG Trade Activity graph changes additively only (IR form and built blobs vs the T2.5 IR). */
export function taAdditiveCheck(baseIr, nextIr) {
  const problems = [];
  const J = (x) => JSON.stringify(x);
  for (const name of [T21.FLOW, T21.LINE]) {
    const b = baseIr.forms.find((f) => f.name === name), n = nextIr.forms.find((f) => f.name === name);
    if (!n) { problems.push(`${name}: removed`); continue; }
    for (const f of b.fields) {
      const x = n.fields.find((y) => y.id === f.id);
      if (!x) problems.push(`${name}: field ${f.id} removed`);
      else if (J(x) !== J(f)) problems.push(`${name}: field ${f.id} changed`);
    }
    if (name === T21.FLOW) {
      const bs = T21.flatSteps(b.workflow.steps), ns = T21.flatSteps(n.workflow.steps);
      if (bs.length !== ns.length) problems.push(`${name}: step count ${bs.length} → ${ns.length}`);
      for (const s of bs) {
        const x = ns.find((y) => y.stage_code === s.stage_code);
        if (!x) { problems.push(`${s.stage_code}: step removed`); continue; }
        for (const k of ["name", "condition", "actor", "assignee_fields", "send_back_to", "reject_visible", "withdraw_hidden", "sla_minutes", "decision"]) if (J(s[k]) !== J(x[k])) problems.push(`${s.stage_code}: ${k} changed`);
        for (const [k, v] of Object.entries(s.field_permissions || {})) {
          const nv = x.field_permissions?.[k];
          if (nv === v) continue;
          const add = TA_PERMISSION_ADDITIONS[s.stage_code]?.[k];
          if (!(add && nv === add && v === "ReadOnly")) problems.push(`${s.stage_code}: permission ${k} ${v} → ${nv}`);
        }
        for (const k of Object.keys(x.field_permissions || {})) if (!(k in (s.field_permissions || {})) && TA_PERMISSION_ADDITIONS[s.stage_code]?.[k] !== x.field_permissions[k]) problems.push(`${s.stage_code}: unplanned permission ${k}`);
      }
      if (J(b.workflow.gotos) !== J(n.workflow.gotos)) problems.push(`${name}: gotos changed`);
    }
  }
  const ba = T21.buildAll(baseIr).artifacts, na = T21.buildAll(nextIr).artifacts;
  for (const id of [T21.FLOW_ID, T21.LINE_ID]) {
    const d = entityDiff(ba.find((a) => a.id === id).blob, na.find((a) => a.id === id).blob);
    if (d.refused.length) problems.push(`${id}: built blob not additive (${d.refused.slice(0, 3).join(" | ")})`);
    if (!Object.keys(TA_PERMISSION_ADDITIONS).length && (d.added.length || d.changed.length)) problems.push(`${id}: built blob changes (${d.added.length} added, ${d.changed.length} changed) although no addition is planned`);
  }
  return problems;
}

// ── IR patch ───────────────────────────────────────────────────────────────────────────────────────────────
const asciiJson = (j) => JSON.stringify(j, null, 2).replace(/[\u0080-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const J = (x) => JSON.stringify(x);
export function patchSpec(ir) {
  const changes = [];
  for (const [n, items] of NEW_LISTS) if (!ir.lists.some((l) => l.name === n)) { ir.lists.push({ name: n, items }); changes.push(`list + ${n} (${items.length})`); }
  for (const [n, add] of Object.entries(LIST_APPENDS)) {
    const l = ir.lists.find((x) => x.name === n);
    if (!l) throw new Error(`list ${n} missing`);
    const miss = add.filter((x) => !l.items.includes(x));
    if (miss.length) { l.items.push(...miss); changes.push(`list ${n} += ${miss.join(", ")}`); }
  }
  for (const [fn, adds] of Object.entries(FIELD_ADDS)) {
    const f = ir.forms.find((x) => x.name === fn);
    if (!f) throw new Error(`${fn} missing from the IR`);
    for (const a of adds) if (!f.fields.some((x) => x.id === a.id)) { f.fields.push(structuredClone(a)); changes.push(`${fn} + ${a.id}:${a.type}${a.section ? ` [${a.section}]` : ""}`); }
  }
  for (const [fn, chg] of Object.entries(FIELD_CHANGES)) {
    const f = ir.forms.find((x) => x.name === fn);
    for (const [id, props] of Object.entries(chg)) {
      const fld = f.fields.find((x) => x.id === id);
      if (!fld) throw new Error(`${fn}.${id} missing`);
      if (props.required === false && fld.required) { delete fld.required; changes.push(`${fn}.${id} optional`); }
    }
  }
  for (const [fn, dn] of Object.entries(DISPLAY)) { const f = ir.forms.find((x) => x.name === fn); if (f.displayName !== dn) { f.displayName = dn; changes.push(`${fn} displayName ${dn}`); } }
  // PG Posting Line: inserted right after PG Settlement (its parent)
  if (!ir.forms.some((f) => f.name === POSTING_LINE)) {
    const i = ir.forms.findIndex((f) => f.name === SETTLEMENT);
    ir.forms.splice(i + 1, 0, structuredClone(POSTING_LINE_FORM));
    changes.push(`+ dataform ${POSTING_LINE} (${POSTING_LINE_FORM.fields.length} fields)`);
  }
  // the deduction graph replaces the legacy claim graph (D53)
  const claim = ir.forms.find((f) => f.name === CLAIM);
  const wf = { steps: deductionSteps(), gotos: [] };
  if (J(claim.workflow) !== J(wf)) { claim.workflow = wf; changes.push(`${CLAIM} workflow → ${wf.steps.length} steps (deduction graph, D53)`); }
  // model descriptions stay under 250 characters (Kissflow answers a longer Description with a bare 413)
  const desc = "Customer deduction (display name PG Deduction; id kept): intake by channel, matching to activity lines, classification, close of the remainder with a dispute; sales-unit claiming and write-off exist for Phase 4. Contract: PHASE3-FLOWS.md.";
  if (claim.description !== desc) { claim.description = desc; changes.push(`${CLAIM} description`); }
  const stl = ir.forms.find((f) => f.name === SETTLEMENT);
  const sdesc = "Posting set (display name PG Posting Set; id kept): one per settled activity round (rebate settlements in Phase 5), park and post status, totals, idempotency key; documents in PG Posting Line. Simulated ERP.";
  if (stl.description !== sdesc) { stl.description = sdesc; changes.push(`${SETTLEMENT} description`); }
  // grants
  for (const g of GRANT_CHANGES) {
    const p = ir.permissions.find((x) => x.role === g.role && x.model === g.model);
    if (!p) throw new Error(`grant ${g.role} -> ${g.model} missing`);
    if (p.level !== g.level) { changes.push(`grant ${g.role} -> ${g.model} ${p.level} → ${g.level}`); p.level = g.level; p.intent = `T3.1: ${g.why}`; }
  }
  for (const g of GRANT_ADDS) if (!ir.permissions.some((x) => x.role === g.role && x.model === g.model)) {
    ir.permissions.push({ role: g.role, model: g.model, level: g.level, scope: g.scope, intent: `T3.1: ${g.why}` });
    changes.push(`grant + ${g.role} -> ${g.model} ${g.level} (${g.scope})`);
  }
  const m = ir.security?.matrix;
  if (m) {
    for (const g of [...GRANT_CHANGES, ...GRANT_ADDS]) {
      m[g.model] ||= { flowType: g.model === POSTING_LINE ? "Form" : undefined };
      const want = `${g.level} (T3.1: D66)`;
      if (!String(m[g.model][g.role] || "").startsWith(g.level)) m[g.model][g.role] = want;
    }
  }
  // documentation blocks (not read by the builder)
  if (ir.workflow_meta?.sections_contract && J(ir.workflow_meta.sections_contract[CLAIM]) !== J(DED_SECTIONS)) ir.workflow_meta.sections_contract[CLAIM] = [...DED_SECTIONS];
  if (Array.isArray(ir.workflow_meta?.conditions) && !ir.workflow_meta.conditions.some((c) => c.flow === CLAIM && /PHASE3-FLOWS/.test(c.condition))) {
    ir.workflow_meta.conditions = ir.workflow_meta.conditions.filter((c) => c.flow !== CLAIM);
    ir.workflow_meta.conditions.push({ flow: CLAIM, step: "(all PG Deduction steps)", condition: "see runs/promotion-governance/PHASE3-FLOWS.md", why: "rebase T3.1: binary AND/OR, NOT(ISBLANK()) on the Claimers field assignee, HAS() on Close_Outcome; applied with the workflow-ext function-category fix" });
  }
  if (!ir.architecture.rebase_t31) {
    ir.architecture.rebase_t31 = {
      date: "2026-10-05",
      summary: "PG Claim → PG Deduction (display name; id kept; deduction graph replaces the legacy claim graph through the retire procedure, D53); PG Claim Line / PG Settlement (→ PG Posting Set) / PG Dispute fields appended; new PG Posting Line; 8 lists + 2 appends; D66 grants. PG Trade Activity untouched (T3.1-02 audit: no permission missing).",
      contract: "runs/promotion-governance/PHASE3-FLOWS.md",
      ir: "tooling/kf/rebase-t31-ir.mjs",
      plan: "tooling/kf/apply-rebase-t35.mjs (offline plan + read-only dry run; --apply is the controller's T3.5 step after the legacy claims are retired)",
    };
    changes.push("architecture.rebase_t31");
  }
  return changes;
}

// ── build: engine + display names + workflow-ext on both graphs ────────────────────────────────────────────
export function buildAll(ir) {
  const { artifacts, ta, extLog } = T21.buildAll(ir);
  const form = ir.forms.find((f) => f.name === CLAIM);
  const ded = artifacts.find((a) => a.id === CLAIM_ID);
  const dedExtLog = applyExt(ded.blob, extOfDeduction(form));
  return { artifacts, ta, extLog, ded, dedExtLog };
}

// ── deduction graph checks (built, ext-applied draft) ──────────────────────────────────────────────────────
const vals = (b) => Object.values(b).filter((x) => x && typeof x === "object");
export function checkDeductionGraph(blob, form) {
  const problems = [];
  const acts = vals(blob).filter((a) => a.Kind === "Activity");
  const byName = new Map(acts.map((a) => [a.Name, a]));
  const steps = form.workflow.steps;
  const fieldsById = new Map(vals(blob).filter((f) => f.Kind === "Field").map((f) => [f.Id, f]));
  const codes = steps.map((s) => s.stage_code);
  if (new Set(codes).size !== codes.length) problems.push("duplicate stage codes");
  if (J(Object.fromEntries(steps.map((s) => [s.stage_code, s.name]))) !== J(EXPECTED_DED)) problems.push(`steps ${J(steps.map((s) => `${s.stage_code}=${s.name}`))} are not the stage map's DED rows`);
  if (acts.filter((a) => a.NodeType !== "GotoTask").length !== steps.length) problems.push(`${acts.length} activities for ${steps.length} steps (legacy steps left?)`);
  if (byName.get(steps[0].name)?.NodeType !== "StartEvent") problems.push("first step is not the StartEvent");
  if (byName.get(steps.at(-1).name)?.NodeType !== "EndEvent") problems.push("last step is not the EndEvent");
  if (steps[0].actor !== "Claims Analyst") problems.push("DED.INTAKE: the initiator must be the Claims Analyst (InitiateItems through the Editable grant)");
  const tasks = steps.slice(1, -1);
  for (const s of tasks) {
    const a = byName.get(s.name);
    if (!a) { problems.push(`${s.stage_code}: activity "${s.name}" not built`); continue; }
    if (a.NodeType !== "UserTask") problems.push(`${s.stage_code}: NodeType ${a.NodeType}`);
    const ex = blob[(a["Activity::Expression"] || [])[0]];
    if (s.condition) { if (!ex || ex.ExpressionStr !== s.condition || !ex["Expression::Node"]?.length) problems.push(`${s.stage_code}: condition not compiled (${s.condition})`); }
    else if (ex) problems.push(`${s.stage_code}: unexpected condition ${ex.ExpressionStr}`);
    const res = (a["Activity::Resource"] || []).map((id) => blob[id]).filter(Boolean);
    if (!res.length) problems.push(`${s.stage_code}: no assignee`);
    for (const r of res.filter((r) => r.ValueType === "Field" && r.Field !== "_created_by")) {
      const t = fieldsById.get(r.Field)?.Type;
      if (!["User", "MultiUser"].includes(t)) problems.push(`${s.stage_code}: assignee field ${r.Field} is ${t}`);
      if (!String(s.condition || "").includes(`NOT(ISBLANK(${r.Field}))`)) problems.push(`${s.stage_code}: field assignee ${r.Field} without NOT(ISBLANK(${r.Field})) in the condition (probe P3)`);
    }
    if (s.actor && !res.some((r) => r.ValueType === "AppRole" && r.DisplayValue === s.actor)) problems.push(`${s.stage_code}: role ${s.actor} not assigned`);
    for (const f of s.assignee_fields || []) if (!res.some((r) => r.ValueType === "Field" && r.Field === f)) problems.push(`${s.stage_code}: field assignee ${f} missing`);
    if ((a["ActivityDefaultSLA::SLA"] || []).length) problems.push(`${s.stage_code}: unexpected SLA`);
  }
  // Phase 4 isolation (D58): the claim step needs a Phase 4-only route value; write-off needs a Phase 4-only outcome
  const cond = (code) => String(steps.find((s) => s.stage_code === code)?.condition || "");
  if (!cond("DED.UNIT_CLAIM").includes('Claim_Route = "Sales unit"') || !cond("DED.UNIT_CLAIM").includes(REMAINDER)) problems.push("DED.UNIT_CLAIM must need Claim_Route = \"Sales unit\" and a remainder (Phase 4 only, D58)");
  if (cond("DED.WRITEOFF") !== 'HAS(Close_Outcome, "Write-off")') problems.push("DED.WRITEOFF must run only on a Write-off close outcome");
  if (!cond("DED.CLOSE").includes(REMAINDER) || !cond("DED.CLOSE").includes("Duplicate_Amount > 0")) problems.push("DED.CLOSE must run on a remainder or a duplicate");
  for (const n of vals(blob).filter((n) => n.Kind === "Node" && n.Type === "Function" && /^(AND|OR)$/.test(n.Value))) if ((n["Node::Node"] || []).length !== 2) problems.push(`${n.Value} node ${n.Id} has ${(n["Node::Node"] || []).length} arguments`);
  const probe = structuredClone(blob);
  if (fixFunctionCategories(probe) + fixComparisonCategory(probe)) problems.push("function/comparison node(s) not re-homed");
  // buttons: Reject hidden everywhere (retire uses Reject only on the LEGACY steps, before this graph is published, P7)
  const row = blob[blob[blob.Root]?.["Button::Row"]?.[0]];
  const cols = [...(row?.["Row::Column"] || []), ...(row?.["Initiator::Column"] || [])].map((id) => blob[id]).filter(Boolean);
  const perm = (colName, act) => (cols.find((c) => c.Name === colName)?.["Column::Permission"] || []).map((p) => blob[p]).find((p) => p?.Activity === act.Id);
  for (const s of tasks) {
    const a = byName.get(s.name);
    if (!a) continue;
    if (perm("Reject", a)?.Permission !== "Hidden") problems.push(`${s.stage_code}: Reject must be Hidden`);
    if (perm("Withdraw", a)?.Permission !== "Hidden") problems.push(`${s.stage_code}: Withdraw must be Hidden`);
    const sb = perm("Send back", a);
    if (s.send_back_to === "Hidden" && sb?.Permission !== "Hidden") problems.push(`${s.stage_code}: Send back must be Hidden`);
    if (Array.isArray(s.send_back_to)) {
      const targets = (sb?.["Permission::SendBackActivity"] || []).map((id) => blob[blob[id]?.Activity]?.Name);
      if (!sb?.IsSendbackEnabled || J([...targets].sort()) !== J([...s.send_back_to].sort())) problems.push(`${s.stage_code}: send-back targets ${J(targets)} vs ${J(s.send_back_to)}`);
    }
  }
  // per-step permissions as compiled
  const pOf = (code) => { const s = steps.find((x) => x.stage_code === code); return s && byName.get(s.name) ? T21.effectivePerms(blob, byName.get(s.name).Id) : {}; };
  const ed = (code) => Object.entries(pOf(code)).filter(([, v]) => v === "Editable" || v === "Mandatory").map(([k]) => k);
  if (steps.some((s) => Object.values(s.field_permissions || {}).includes("Mandatory"))) problems.push("a Mandatory permission (D22: unwritable over REST)");
  const want = { "DED.MATCH": ["§Matching", "§Validation", "Promotion", "Claimers", "Claim_Route"], "DED.UNIT_CLAIM": ["§Sales Unit Claim", "Unmatched_Amount", "Promotion"], "DED.CLOSE": ["§Close", "§Settlement", "Classification", "Write_off_Amount"], "DED.WRITEOFF": ["§Write-off Decision"] };
  for (const [code, keys] of Object.entries(want)) for (const k of keys) if (!ed(code).includes(k)) problems.push(`${code}: ${k} not editable`);
  const secOf = (k) => (k.startsWith("§") ? k.slice(1) : form.fields.find((f) => f.id === k)?.section);
  const wo = ed("DED.WRITEOFF").filter((k) => secOf(k) !== DSEC.writeoff);
  if (wo.length) problems.push(`DED.WRITEOFF edits more than the write-off decision: ${wo.join(", ")}`);
  for (const code of ["DED.MATCH", "DED.UNIT_CLAIM", "DED.WRITEOFF"]) if (ed(code).includes("§Intake") || ed(code).includes("§Statement")) problems.push(`${code}: the statement is editable after intake`);
  for (const i of [...validateBlob({ label: CLAIM_ID, blob }), ...checkHygiene(blob, CLAIM_ID)].filter((i) => i.level === "error")) problems.push(`${i.code}: ${i.msg}`);
  return problems;
}

// ── PHASE3-FLOWS.md (the app team's contract), generated from the IR ───────────────────────────────────────
export function renderDoc(ir) {
  const claim = ir.forms.find((f) => f.name === CLAIM);
  const steps = claim.workflow.steps;
  const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");
  const who = (s) => [s.actor ? `role ${s.actor}` : null, ...(s.assignee_fields || []).map((f) => `field \`${f}\``)].filter(Boolean).join(" + ") || "—";
  const sb = (s) => (s.send_back_to === undefined ? "—" : s.send_back_to === "Hidden" ? "hidden" : s.send_back_to.join(", "));
  const permSummary = (s) => {
    const e = Object.entries(s.field_permissions || {});
    const sec = e.filter(([k, v]) => v === "Editable" && DED_SECTIONS.includes(k)).map(([k]) => k);
    const fld = e.filter(([k, v]) => v === "Editable" && !DED_SECTIONS.includes(k)).map(([k]) => k.replace(/ /g, "_"));
    return [sec.length ? `**Edit:** ${sec.join(", ")}` : null, fld.length ? `**Edit fields:** ${fld.join(", ")}` : null].filter(Boolean).join("<br>") || "Read-only";
  };
  const fieldTable = (form, newIds, extra = () => "") => {
    const out = ["| Section | Field id | Type | List / reference | New in T3.1 |", "|---|---|---|---|---|"];
    for (const f of form.fields) out.push(`| ${esc(f.section || "—")} | \`${f.id}\` | ${f.type}${f.required ? " (required)" : ""} | ${esc(f.referredList || f.ref || "")} | ${newIds.has(f.id) ? "yes" : esc(extra(f))} |`);
    return out;
  };
  const L = [];
  L.push("# Phase 3 flows — backend contract (rebase T3.1)", "");
  L.push("Generated by `node tooling/kf/rebase-t31-ir.mjs --doc` from `runs/promotion-governance/app-spec.json`. Do not edit by hand; change `tooling/kf/rebase-t31-ir.mjs`, re-run `--write` and `--doc`.", "");
  L.push("**Status:** authored and validated offline (engine validators, workflow-ext, graph checks, additive check of PG Trade Activity, offline apply plan). **Not applied.** The controller applies it in T3.5 with `node tooling/kf/apply-rebase-t35.mjs --apply`, after the legacy claim items are retired (below). Decisions: D53 (retire procedure for the claim graph), D57, D58, D63, D64, D66, D67 (all Proposed) and D68–D72 (Proposed with this task).", "");
  L.push("## Flows", "");
  L.push("| IR name (key) | Display name in Kissflow | Flow id | Type | T3.1 change |", "|---|---|---|---|---|");
  L.push(`| ${CLAIM} | ${DISPLAY[CLAIM]} | \`${CLAIM_ID}\` | Process | fields appended; 2 fields optional; **graph replaced** (retire procedure, D53) |`);
  L.push(`| ${CLAIM_LINE} | ${CLAIM_LINE} | \`${slugId(CLAIM_LINE)}\` | Dataform | fields appended |`);
  L.push(`| ${CLAIM_DOC} | ${CLAIM_DOC} | \`${slugId(CLAIM_DOC)}\` | Dataform | list PG Intake Channel += Statement, Portal claim (no field change) |`);
  L.push(`| ${SETTLEMENT} | ${DISPLAY[SETTLEMENT]} | \`${SETTLEMENT_ID}\` | Dataform | fields appended; Claim optional |`);
  L.push(`| ${POSTING_LINE} | ${POSTING_LINE} | \`${POSTING_LINE_ID}\` | Dataform | **new** |`);
  L.push(`| ${DISPUTE} | ${DISPUTE} | \`${slugId(DISPUTE)}\` | Board (Case) | fields appended; statuses unchanged |`);
  L.push(`| ${T21.FLOW} | PG Trade Activity | \`${T21.FLOW_ID}\` | Process | **none** (the published graph is not republished; see the permission audit) |`, "");
  L.push("- IR names stay the keys (references, grants, the seed map and the app's `kf:blueprint` find flows by them). Only the model's display name changes; the flow shell keeps the IR name, as T2.5 left PG Promotion's shell (D72).");
  L.push("- The app registers PG Posting Line in `app/src/services/kissflow/flows.ts` (T3.3-01) and maps `PG Claim` → deductions, `PG Settlement` → posting sets.", "");
  L.push("## PG Deduction: steps (graph order) ↔ stage codes", "");
  L.push("Native step names are neutral and frozen and equal `nativeStepName` in the app's PG Stage Map DED rows (`app/src/seed/stageMap.ts`). Services map the current step to its stage code by name. **DED.CLASSIFY is computed, not a step** (Classification is written at Matching and may be corrected at Close).", "");
  L.push("**Buttons:** Reject is Hidden on every step (P7: enforced over REST). Withdraw is Hidden on every step. Send back is hidden except at Write-off approval (→ Close). Reassign keeps the platform default (Admin break-glass).", "");
  L.push("| # | Stage code | Native step | Assignees | Runs when (condition) | Send back to | Phase |", "|---|---|---|---|---|---|---|");
  steps.forEach((s, i) => L.push(`| ${i + 1} | \`${s.stage_code}\` | ${esc(s.name)} | ${esc(i === 0 ? "initiator: role Claims Analyst (also the Claim Intake agent in the analyst's session)" : i === steps.length - 1 ? "—" : who(s))} | ${s.condition ? `\`${esc(s.condition)}\`` : i === 0 || i === steps.length - 1 ? "—" : "always"} | ${esc(sb(s))} | ${PHASE4_STEPS.has(s.stage_code) ? "4 (exists, unused in Phase 3)" : "3"} |`));
  L.push("", "| Stage code | Decisions (UI) | Permissions (sections not listed are ReadOnly) | Note |", "|---|---|---|---|");
  for (const s of steps) L.push(`| \`${s.stage_code}\` | ${esc((s.decision || []).join(" / ") || "—")} | ${s.field_permissions ? esc(permSummary(s)) : "—"} | ${esc(s.note || "")} |`);
  L.push("", "**How a Phase 3 deduction moves:** Intake → Matching (lines matched; amounts and Classification written; links recorded) → Close **only when** `Unmatched_Amount > 0` or `Duplicate_Amount > 0` (outcome Dispute, a PG Dispute card per remainder) → Completed. A fully matched deduction goes Matching → Completed. Sales unit review and claim never runs in Phase 3 (`Claim_Route` is blank), Write-off approval never runs (`Close_Outcome` never holds Write-off). A test asserts no Phase 3 service writes `Claim_Route`, `Claimers` or `Force_Submitted` (checklist §4).", "");
  L.push("**Numbers written at Matching (all Number):** `Matched_Amount` = Σ matched line amounts; `Duplicate_Amount` (existing field, Validation section) = Σ duplicate lines; `Unmatched_Amount` = Statement_Amount − matched − duplicate (never negative). Write them **before** submitting Matching: the Close condition reads them at the transition. A blank number reads as not > 0.", "");
  L.push("**Link to finance review (D55, D63, D30):** the Exception Queue Worker records a *proposed* link (`Link_Status = Proposed`, `Promotion` = the activity); the analyst applies it (`Applied`, `Linked_At`, `Linked_By_Name`). Applying writes the activity's Deduction Link section (`Claim_Source = Deduction`, `Deduction` = this deduction, `Statement_Reference`, `Statement_Amount`, `Deduction_Claim_Amount`) at ACT.APPROVED, HOLD, EXEC or EXEC_LATE and submits: the deduction jump skips to ACT.FIN. A further deduction on an activity already linked only adds its matched lines and `Deduction_Claim_Amount` (D63). When the analyst is not the activity's assignee the hand-off is the M2 contract; the one-account demo applies it now (M1) and says so (D30). `Blocked` = the link was refused (activity past finance review, or already claimed through execution).", "");
  L.push("## PG Deduction fields", "");
  L.push("Every new field is **optional in Kissflow**; the UI gates (D22: a step-Mandatory field is refused on the REST update route). Legacy fields are kept (never deleted); the obsolete Settlement section is editable only at Close. `Promotion` and `Retail_Partner` become **optional** (a deduction exists before it is matched; the intake gate asks for a customer account or a settlement account).", "");
  L.push(...fieldTable(claim, new Set(FIELD_ADDS[CLAIM].map((f) => f.id)), (f) => (FIELD_CHANGES[CLAIM][f.id] ? "now optional" : "")));
  L.push("", "**Design name → field id where they differ:** Customer_Account = `Retail_Partner`; Linked activity = `Promotion` (Reference → PG Promotion = PG Trade Activity); Description = `Deduction_Description` (a field id `Description` would sit beside model properties in the draft); Intake channel / Origin = `Intake_Channel` (list PG Deduction Channel: Statement deduction, Portal claim, Email, Manual, WhatsApp — the UI labels the simulated channels; PG Claim Document keeps its own list); channel note (e.g. an Excel attachment) = the existing `Claim_Format`; pre-rebase = `Pre_Rebase` (written at Intake when S3 reseeds a decided deduction, D64); Suspected_Sales_Units = Textarea of sales-unit codes (D69: PG Sales Unit is a dataform, not a list; Phase 4 only).", "");
  L.push("## PG Claim Line fields", "");
  L.push(...fieldTable(ir.forms.find((f) => f.name === CLAIM_LINE), new Set(FIELD_ADDS[CLAIM_LINE].map((f) => f.id))));
  L.push("", "**Reused:** activity line = `Promotion_Line` (Reference → PG Promotion Line); invoice no. = `Retailer_Line_Reference`; line decisions = `Accepted_Amount`, `Decided_By` (Agent for the Settler), `Decided_By_Name`, `Decided_At`. `Duplicate_Of_Line` is Text holding the earlier line's business id (`<deduction>-L<n>`), beside the existing `Duplicate_Flag` / `Duplicate_Of_Reference` (D71: a self-reference on the dataform is not probed). `Match_Status` (Matched / Duplicate / Unmatched) is the deduction-line status; the legacy `Claim_Line_Status` stays for decisions.", "");
  L.push("## PG Claim Document", "");
  L.push(`- \`Intake_Channel\` (list PG Intake Channel): ${esc(ir.lists.find((l) => l.name === "PG Intake Channel").items.join(", "))}. Statement and Portal claim are appended. The live values for the simulated channels are **\`Email (simulated)\` and \`WhatsApp (simulated)\`** (append-only list, not renamed): the app's document-channel map must write those, not \`Email\` / \`WhatsApp\` (P9).`);
  L.push("- The link to the deduction is the existing `Claim` reference (same flow id). The deduction links back through `Claim_Document`. Retail Partner keeps Editable / my on this form (the portal claim, D36, D65).", "");
  L.push("## PG Posting Set (PG Settlement) fields", "");
  L.push(...fieldTable(ir.forms.find((f) => f.name === SETTLEMENT), new Set(FIELD_ADDS[SETTLEMENT].map((f) => f.id)), (f) => (FIELD_CHANGES[SETTLEMENT][f.id] ? "now optional" : "")));
  L.push("", "- **Rounds (D54):** one posting set per finance-review pass of an activity (`Source = Activity`, `Activity`, `Round`); pre-rebase posted settlements read as posted rounds with `Pre_Rebase = Yes`.");
  L.push("- **Park and post (D67):** on entry to ACT.POST_APPR the split is parked: `Park_Status = Parked`, `Parked_At`, `Idempotency_Key = <activity>:R<round>:A<attempt>:park`, `ERP_Doc_Numbers` (simulated). Approve posts (`Posted`, the existing `Posted_At`, `ERP_Posting_Status` / `ERP_Posting_Reference`; `Posted_By_Person` = the human Commercial Finance approver's PG Person id, D29). A send-back reverses the parked set (`Park_Status = Reversed`, the existing `Reversed` = true and `Reversal_Reason`, `Reversed_At`); the next entry writes a new set with the same `Round` and `Attempt` + 1. Posting a Reversed set is refused. Everything is labelled Simulated ERP.");
  L.push("- **Required fields kept:** `Settlement_Title`, `Settlement_Amount` (= Total_Gross) and `Settlement_Route` (Phase 3 rounds: `Posting approval`, appended to PG Settlement Route). `Rebate_Settlement` waits for Phase 5; `Source` already has the value Rebate settlement (unused).", "");
  L.push("## PG Posting Line (new dataform)", "");
  L.push(...fieldTable(ir.forms.find((f) => f.name === POSTING_LINE), new Set(POSTING_LINE_FORM.fields.map((f) => f.id))));
  L.push("", "One row per posting document (at most 4 per set: customer credit note; principal debit note **or** fund draw; distributor share; margin adjustment; zero documents omitted). `Doc_Type`, `Posting_Key`, `Tax_Code`, `Tax_Calculated` come from PG Posting Rule; `Account` is the settlement, supplier, fund or GL account. `Posting_Status` uses PG Park Status. Status is named `Posting_Status` (not `Status`) to keep clear of system item properties (D72).", "");
  L.push("## PG Dispute (board) routing fields", "");
  L.push(...fieldTable(ir.forms.find((f) => f.name === DISPUTE), new Set(FIELD_ADDS[DISPUTE].map((f) => f.id))));
  L.push("", "- **Customer disputes (D59):** the UI copies the route by `Dispute_Reason` from PG Dispute Route: `Route` (reference), `Route_To`, `Requires_Extra_Approval`, `Dispute_Category`, the existing `SLA_Days` / `SLA_Due_Date`; `Dispute_Owner` (MultiUser, Kissflow users from PG Person.Kissflow_User_Id) is the resolved owner beside the existing `Dispute_Owner_Name`; `Owner_Person_Ids` (comma-separated PG Person ids, also for persons without a Kissflow user), `Owner_Role` (the role queue when no person owns it, e.g. Commercial Finance) and `Owner_Note` (the plain sentence: who owns it and why) carry the app's DisputeRouting. The Claims Analyst stays the board coordinator. The deduction is the existing `Claim` reference, the activity the existing `Promotion` (required, unchanged).");
  L.push("- **Principal disputes** are routed on PG Trade Activity (ACT.P_ACCEPT → ACT.P_DISPUTE / _INIT / _L3 (+ _EXTRA)), not on the board.", "");
  L.push("## PG Trade Activity: Phase 3 permission audit (T3.1-02)", "");
  L.push(`The published graph is **not changed**: \`--check\` proves the IR and the built blobs equal the T2.5 IR (${T25_REF}). Every Phase 3 write per step is already permitted:`, "");
  L.push("| Stage code | Must be editable | Must be hidden / read-only | Why |", "|---|---|---|---|");
  for (const a of TA_AUDIT) L.push(`| \`${a.code}\` | ${a.readOnly ? "nothing (read-only for every section)" : esc((a.edit || []).join(", "))} | ${esc([...(a.hidden || []).map((f) => `${f} hidden`), ...(a.readOnlyFields || []).map((f) => `${f} read-only`)].join(", ") || "—")} | ${esc(a.why)} |`);
  L.push("", "Write order the services must keep (P10): `Proof_Due_Date` at ACT.EXEC right after entry; `Cofunding_Initial` on the first entry to ACT.FIN; `Posting_Set` and the Finance fields at ACT.FIN before submit (posting approval is read-only); `ERP_Status`, `Principal_Acceptance_Required`, `Dispute_Approver`, `Dispute_Extra_Approver` at ACT.ERP before it completes. History for items already past a step stays blank live (D64, writer SOFT set).", "");
  L.push("## Lists", "");
  L.push("| List | Items | Change |", "|---|---|---|");
  for (const [n, items] of NEW_LISTS) L.push(`| ${n} | ${esc(items.join(", "))} | new |`);
  for (const [n, add] of Object.entries(LIST_APPENDS)) L.push(`| ${n} | ${esc(ir.lists.find((l) => l.name === n).items.join(", "))} | += ${esc(add.join(", "))} (append-only) |`);
  L.push("", "Existing lists used by new fields: PG Recovery Method (Debit note, Fund draw), PG Fund Check (NA, Yes, No), PG Dispute Route Target (Finance, Initiator, Level 3), PG Dispute Category, PG Yes No. **App mappings (D57):** finance decision 5 values 1:1 with PG Finance Decision; proof status none↔Pending, submitted↔Attached, verified↔Accepted, rejected↔Insufficient.", "");
  L.push("## Grants (D66)", "");
  for (const g of GRANT_CHANGES) L.push(`- ${g.role} → ${g.model}: ReadOnly → **${g.level}**. ${g.why}.`);
  for (const g of GRANT_ADDS) L.push(`- ${g.role} → ${g.model}: **${g.level}** (new, scope ${g.scope}). ${g.why}.`);
  L.push("- No grant above Editable. An Editable **dataform** grant is the engine's member contract `Member [Delete]` (security.grant_semantics), exactly like every existing Editable dataform grant, so the four new Editable dataform grants carry the platform's row-delete permission; no service or script deletes (D68, Proposed: a Member grant without Delete is not probed for writes). Viewer grants carry nothing. External roles are filtered to their own principal / account by the UI (PRODUCTION.md risk).", "");
  L.push("## Retire procedure for the legacy claim items (D53; controller, T3.5)", "");
  L.push("1. The legacy claim steps show Reject (the legacy graph has no Button column, so Reject is the platform default: shown). The dry run reads the live draft and confirms no Reject is Hidden there; if one is, the runner stops (enable it, publish, then retire).");
  L.push("2. `npm run kf:rebase -- retire-claims --apply` (app) rejects every **open** legacy claim item with \"[RETIRED] rebase phase 3\". Completed legacy items cannot be rejected: they stay Completed and are left out on read when a deduction with the same business id exists; their children (claim lines, match results, claim documents, disputes, settlements) alias to the deduction (the D50 pattern).");
  L.push("3. `node tooling/kf/apply-rebase-t35.mjs --apply` refuses to replace the graph while an open legacy item exists (the legacy step `Intake` keeps its activity id in the new graph, so an open item would continue inside it). Then: lists → PG Claim Line / PG Posting Set appends → PG Dispute append → PG Posting Line created → the PG Deduction graph (backup, replace, permission back-refs, explicit publish, PublishedAt check, read-back) → grants (audited).");
  L.push("4. `npm run kf:rebase -- seed-s3 --apply` seeds the S3 deductions as new items with the same business ids.", "");
  L.push("## Smoke tests right after the publish (before seeding)", "");
  L.push("- A fresh `[TEST]` deduction: Intake → Matching with `Unmatched_Amount = 0`, `Duplicate_Amount = 0` → **Completed** (Close skipped).");
  L.push("- A second `[TEST]` deduction with `Unmatched_Amount > 0` and `Claim_Route` blank: Matching → **Close** (Sales unit review and claim skipped: a remainder never reaches it in Phase 3) → Completed with `Close_Outcome = Dispute`.");
  L.push("- `Reject` refused over REST on both (Hidden, P7); the `HAS(Close_Outcome, …)` and `>` conditions submit without 01088 (function categories re-homed).");
  L.push("- A posting set and two posting lines written and read back by Commercial Finance; a principal session reads the set and its lines.");
  L.push("- Close the test items through Close → Completed (Reject is hidden on the new graph); title them `[TEST]` so services leave them out.", "");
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
    const base = JSON.parse(execFileSync("git", ["show", `${T25_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
    const additive = taAdditiveCheck(base, next);
    const b = buildAll(next);
    const audit = auditTaPermissions(b.ta.blob, next.forms.find((f) => f.name === T21.FLOW));
    const graph = checkDeductionGraph(b.ded.blob, next.forms.find((f) => f.name === CLAIM));
    const taGraph = T21.checkGraph(b.ta.blob, next.forms.find((f) => f.name === T21.FLOW));
    console.log(`PG Trade Activity additive vs ${T25_REF}: ${additive.length} problem(s)`); additive.forEach((p) => console.log("  " + p));
    console.log(`PG Trade Activity graph checks (T2.1): ${taGraph.length} problem(s)`); taGraph.forEach((p) => console.log("  " + p));
    console.log(`T3.1-02 permission audit (${TA_AUDIT.length} steps): ${audit.length} problem(s)`); audit.forEach((p) => console.log("  " + p));
    console.log(`PG Deduction graph checks: ${graph.length} problem(s)`); graph.forEach((p) => console.log("  " + p));
    if (additive.length + audit.length + graph.length + taGraph.length) process.exit(1);
  }
  if (process.argv.includes("--doc")) {
    const c = cur();
    if (patchSpec(structuredClone(c)).length) { console.error("app-spec.json is not patched yet: run --write first"); process.exit(1); }
    writeFileSync(DOC, renderDoc(c) + "\n");
    console.log(`written ${DOC.replace(ROOT + "/", "")}`);
  }
}
