#!/usr/bin/env node
// Rebase T2.1 (plan 2026-10-05 phase 2, design v2 §2.2–§2.5, §3.4; probes research/14): the PG Trade Activity
// blueprint in the backend IR. This file is the single source for what T2.1 changes in
// runs/promotion-governance/app-spec.json:
//   • PG Promotion → display name "PG Trade Activity" (`displayName`; the IR name and the flow id PG_Promotion_A00
//     are kept, so every name-keyed consumer — references, grants, the seed map, the app's blueprint — still finds it)
//   • ~110 header fields appended in new sections (scope, classification, commercial terms, checkpoints, approvers of
//     record, approval record, stage control, principal approval, cancellation, deduction link, finance, proof
//     acceptance). Every new field is optional in Kissflow; "required" in the design is enforced by the UI gate
//     (D22: a step-Mandatory field is unwritable over REST). Live fields keep id, type and section.
//   • the FULL step graph (Phase 3 and 4 steps included, so it is published once): 40 steps on 40 stage codes
//     (Start, 38 user tasks, End; ACT.ROUTE, the 41st code, is not a step), neutral native step names equal to the app's PG Stage Map (app/src/seed/stageMap.ts),
//     field-based assignees, conditions that AND the global rules (cancel switch, deduction jump) with
//     NOT(ISBLANK(<assignee field>)), overdue twins L1–L4, three GotoTask loops plus the revise loop, send-back
//     targets, per-step permissions, Reject only at ACT.CANCELLED, Withdraw only before approval, SLAs on L1–L4 and the
//     dispute steps. Binary AND/OR only (the reference stores every AND with two arguments).
//   • PG Promotion Line → display name "PG Activity Line": lump-sum or quantity, per-line tax, line claim fields;
//     Plan_Change relabelled "Change Request" (same id).
//   • lists: 10 new, PG Promotion Origin += Bulk Import, Retroactive (append-only)
//   • grants: Approver edits PG Promotion Line (the L1 co-author edits lines); Executive edits PG Promotion (step actor
//     at ACT.CXL_FIN). Nothing else changes.
// What the engine cannot author (Field assignees, gotos, SLAs, buttons, send-back targets) is derived from the IR
// steps by extOf() and applied by tooling/kf/workflow-ext.mjs (applyExt) on the built draft; apply-ir.mjs takes the
// same spec as its `ext` option, so the publish carries the whole graph in one draft PUT. Generic content only.
//
// usage  node tooling/kf/rebase-t21-ir.mjs            check: print what --write would change (no file written)
//        node tooling/kf/rebase-t21-ir.mjs --write    patch app-spec.json in place (idempotent)
//        node tooling/kf/rebase-t21-ir.mjs --doc      (re)write runs/promotion-governance/TRADE-ACTIVITY.md tables
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { applyExt, fixFunctionCategories } from "./workflow-ext.mjs";
import { fixComparisonCategory } from "./patch-comparisons.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SPEC = join(ROOT, "runs/promotion-governance/app-spec.json");
export const DOC = join(ROOT, "runs/promotion-governance/TRADE-ACTIVITY.md");
const { normalizeIR, buildApp } = await import(join(ROOT, "engine", "builders.mjs"));
const { validateBlob, checkHygiene } = await import(join(ROOT, "engine", "validators.mjs"));

export const APP_ID = "Promotion_Management_POC_A00";
export const FLOW = "PG Promotion", LINE = "PG Promotion Line";
export const FLOW_ID = "PG_Promotion_A00", LINE_ID = "PG_Promotion_Line_A00";
export const DISPLAY = { [FLOW]: "PG Trade Activity", [LINE]: "PG Activity Line" };
export const slugId = (n) => `${String(n).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_")}_A00`;

// ── lists ──────────────────────────────────────────────────────────────────────────────────────────────────
export const NEW_LISTS = [
  ["PG Yes No", ["Yes", "No"]],
  ["PG Activity Status", ["Confirmed In Progress", "On Hold By Customer"]],
  ["PG Revision Scope", ["Dates only", "Amount", "Co-funding"]],
  ["PG Principal Decision", ["Approve", "Dispute"]],
  ["PG Principal Acceptance", ["Accept", "Dispute"]],
  ["PG Cancel Timing", ["Before start", "During", "After end"]],
  ["PG Claim Source", ["Execution", "Deduction"]],
  ["PG Finance Decision", ["Send to posting", "Insufficient proof", "Master data correction", "Claim change", "Co-funding change"]],
  ["PG Line Type", ["Lump-sum", "Quantity"]],
  ["PG Proof Status", ["Pending", "Attached", "Accepted", "Insufficient"]],
];
export const LIST_APPENDS = { "PG Promotion Origin": ["Bulk Import", "Retroactive"] };

// ── field helpers (ids follow design v2 §2.2/§2.3; names = id with spaces) ─────────────────────────────────
export const nameOf = (id) => id.replace(/_/g, " ");
const F = (type) => (id, section, x = {}) => ({ id, name: nameOf(id), type, section, ...x });
const T = F("Text"), TA = F("Textarea"), N = F("Number"), B = F("Boolean"), D = F("Date"), U = F("User"), MU = F("MultiUser");
const S = (id, section, list) => ({ id, name: nameOf(id), type: "Select", section, referredList: list });
const MS = (id, section, list) => ({ id, name: nameOf(id), type: "Multiselect", section, referredList: list });
const LOOKUP = {
  "PG Legal Entity": [{ name: "Entity Name", id: "Entity_Name", type: "Text" }],
  "PG Sales Unit": [{ name: "Unit Name", id: "Unit_Name", type: "Text" }],
  "PG Activity Type": [{ name: "Type Name", id: "Type_Name", type: "Text" }],
  "PG Plan Change": [{ name: "Change Title", id: "Change_Title", type: "Text" }],
  "PG Claim": [{ name: "Claim Title", id: "Claim_Title", type: "Text" }, { name: "Claim Reference", id: "Claim_Reference", type: "Text" }],
  "PG Settlement": [{ name: "Settlement Title", id: "Settlement_Title", type: "Text" }],
  "PG Brand": [{ name: "Brand Name", id: "Brand_Name", type: "Text" }],
  "PG Category": [{ name: "Category Name", id: "Category_Name", type: "Text" }],
};
const R = (id, section, ref) => ({ id, name: nameOf(id), type: "Reference", section, ref, lookup: LOOKUP[ref] });
const YN = "PG Yes No";

// ── sections ───────────────────────────────────────────────────────────────────────────────────────────────
// Names must not normalise to a field name (the engine maps section and field names into one lookup).
export const SEC = {
  proposal: "Proposal", principalAgreement: "Principal Agreement", retailAgreement: "Retail Partner Agreement", plan: "Plan", routing: "Routing",
  funds: "Funds Decision", authority: "Authority Decision", terms: "Terms", acceptance: "Acceptance", execution: "Execution", settlement: "Settlement", review: "Review",
  scope: "Scope", classification: "Classification", commercial: "Commercial Terms", checkpoints: "Checkpoints", approvers: "Approvers", record: "Approval Record",
  comments: "Comments", control: "Stage Control", principal: "Principal Approval", cancellation: "Cancellation", deduction: "Deduction Link", finance: "Finance", proof: "Proof Acceptance",
};
export const ALL_SECTIONS = Object.values(SEC);
const HEADER = [SEC.proposal, SEC.plan, SEC.routing, SEC.scope, SEC.classification, SEC.commercial];
const ROUTING = [SEC.checkpoints, SEC.approvers];
/**
 * The Checkpoints fields an L1 scope edit re-routes into (hashed in Routing_JSON, re-verified at every approval). The
 * rest of Checkpoints (pre-plan checkpoint, customer engagement, readiness, review, principal acceptance) is locked at
 * ACT.L1 (design §2.4 rule 5: control sections locked at approval steps; review finding 1).
 */
const ROUTING_OUTPUTS = ["Funds_Review_Required", "Principal_Approval_Required", "Principal_Workspace"];
const EXTERNAL_HIDE = [SEC.routing, SEC.approvers, SEC.record, SEC.funds, SEC.authority, SEC.finance, SEC.deduction, SEC.cancellation];
const LEVELS = [1, 2, 3, 4];

// ── PG Trade Activity: new header fields (appended; all optional) ──────────────────────────────────────────
export const HEADER_FIELDS = [
  // scope (§2.2 Scope; Principal and Customer_Account = the existing Principal and Retail_Partner fields)
  R("Legal_Entity", SEC.scope, "PG Legal Entity"), R("Sales_Unit", SEC.scope, "PG Sales Unit"), S("Account_Level", SEC.scope, "PG Account Level"),
  S("Customer_Group", SEC.scope, "PG Customer Group"), S("Outlet_Class", SEC.scope, "PG Outlet Class"), T("Settlement_Account", SEC.scope), T("Currency_Code", SEC.scope),
  // classification (Objective and Target KPI = the existing Objective and Success_Metric fields)
  R("Activity_Type", SEC.classification, "PG Activity Type"), T("Activity_Class", SEC.classification), T("Activity_Type_Name", SEC.classification), S("Posting_Class", SEC.classification, "PG Posting Class"),
  // commercial terms (Start/End dates, Planned_Spend and Support_Envelope are existing fields); origin batch
  N("Planned_Tax", SEC.commercial), N("Planned_Spend_Incl_Tax", SEC.commercial), N("Principal_Cofunding_Pct", SEC.commercial), T("Principal_Reference", SEC.commercial),
  B("Is_Sell_Out", SEC.commercial), T("Supporting_Document_Ref", SEC.commercial), T("Bulk_Batch", SEC.commercial), N("Bulk_Sequence", SEC.commercial),
  // checkpoints and the routing outputs the step conditions read (Select Yes/No: "=" on a Select is the proven shape)
  S("Principal_Checkpoint", SEC.checkpoints, "PG Principal Checkpoint"), S("Principal_Workspace", SEC.checkpoints, YN), S("Customer_Engagement", SEC.checkpoints, "PG Engagement Mode"),
  S("Readiness_Required", SEC.checkpoints, YN), S("Review_Required", SEC.checkpoints, YN), S("Funds_Review_Required", SEC.checkpoints, YN),
  S("Principal_Approval_Required", SEC.checkpoints, YN), S("Principal_Acceptance_Required", SEC.checkpoints, YN),
  // approvers of record (P2 → Editable where routing runs; P3 → field assignees)
  U("Initiator", SEC.approvers), ...LEVELS.map((n) => MU(`Level_${n}_Approver`, SEC.approvers)), ...LEVELS.map((n) => MU(`Level_${n}_Escalation`, SEC.approvers)),
  N("Approval_SLA_Days", SEC.approvers), TA("Routing_JSON", SEC.approvers), T("Routing_Hash", SEC.approvers), TA("Routing_Explanation", SEC.approvers), T("No_Match_Levels", SEC.approvers),
  MU("Finance_Reviewer", SEC.approvers), MU("Posting_Approver", SEC.approvers),
  // approval record: each approver's own submit writes its stamp; the Deadline Shepherd writes the SLA flag (P4)
  ...LEVELS.flatMap((n) => [U(`Level_${n}_Approved_By`, SEC.record), D(`Level_${n}_Approved_On`, SEC.record)]), ...LEVELS.map((n) => S(`SLA_Breached_L${n}`, SEC.record, YN)),
  TA("Remarks", SEC.comments),
  // stage control (Hold_Reason and the other hold fields stay in Plan)
  T("Stage_Code", SEC.control), S("Activity_Status", SEC.control, "PG Activity Status"), N("Send_Back_Count", SEC.control), N("Revision_Round", SEC.control),
  S("Revision_Scope", SEC.control, "PG Revision Scope"), S("Revise_Requested", SEC.control, YN), D("Proof_Due_Date", SEC.control), S("Proof_Overdue", SEC.control, YN),
  // principal approval (ACT.PRINCIPAL)
  S("Principal_Decision", SEC.principal, "PG Principal Decision"), TA("Principal_Decision_Reason", SEC.principal),
  // cancellation (§2.2 Cancellation; Cancel_Raised_Stage = where the cancel was applied, the Reverse send-back target)
  S("Activity_Cancelled", SEC.cancellation, YN), TA("Cancellation_Reason", SEC.cancellation), R("Cancel_Request", SEC.cancellation, "PG Plan Change"), U("Cancel_Raised_By", SEC.cancellation),
  D("Cancel_Raised_On", SEC.cancellation), T("Cancel_Raised_Stage", SEC.cancellation), S("Cancel_Phase", SEC.cancellation, "PG Cancel Timing"), S("Agreement_Issued", SEC.cancellation, YN),
  MU("Cancel_Approver", SEC.cancellation), U("Cancel_Final_Actor", SEC.cancellation),
  // deduction link (critique #14; PG Claim becomes PG Deduction in Phase 3, same id)
  S("Claim_Source", SEC.deduction, "PG Claim Source"), R("Deduction", SEC.deduction, "PG Claim"), T("Statement_Reference", SEC.deduction), N("Statement_Amount", SEC.deduction),
  N("Deduction_Claim_Amount", SEC.deduction), T("Deduction_Proof_Ref", SEC.deduction), T("Deduction_Invoice_No", SEC.deduction), T("Deduction_Contract_No", SEC.deduction), TA("Unrecognised_Description", SEC.deduction),
  // finance (Phase 3 fields, present now so the graph is published once; PG Settlement becomes PG Posting Set, same id)
  N("Cofunding_Initial", SEC.finance), MS("Finance_Decision", SEC.finance, "PG Finance Decision"), TA("Finance_Comments", SEC.finance), TA("Comments_For_Principal", SEC.finance),
  N("Claim_Total_Gross", SEC.finance), N("Claim_Base", SEC.finance), N("Claim_Tax", SEC.finance), S("Principal_Origin", SEC.finance, "PG Principal Origin"), S("Fund_Check", SEC.finance, "PG Fund Check"),
  N("Fund_Available_At_Check", SEC.finance), S("Recovery_Method", SEC.finance, "PG Recovery Method"), S("Principal_Tax_Calculated", SEC.finance, YN), N("Margin_Pct", SEC.finance),
  R("Posting_Set", SEC.finance, "PG Settlement"), T("ERP_Status", SEC.finance), S("Reapproval_R3_Required", SEC.finance, YN), S("Reapproval_R4_Required", SEC.finance, YN),
  // proof acceptance by the principal and the routed dispute (ACT.P_ACCEPT, ACT.P_DISPUTE*)
  S("Principal_Acceptance", SEC.proof, "PG Principal Acceptance"), S("Dispute_Reason", SEC.proof, "PG Dispute Reason"), S("Dispute_Route_To", SEC.proof, "PG Dispute Route Target"),
  S("Requires_Extra_Approval", SEC.proof, YN), N("Dispute_SLA_Days", SEC.proof), MU("Dispute_Approver", SEC.proof), MU("Dispute_Extra_Approver", SEC.proof), TA("Dispute_Response", SEC.proof),
];

// ── PG Activity Line: new fields (§2.3; SKU, Store, Mechanic and the quantity fields stay) ─────────────────
export const LINE_FIELDS = [
  R("Brand", "Line Detail", "PG Brand"), R("Sub_Category", "Line Detail", "PG Category"), S("Line_Type", "Line Detail", "PG Line Type"), N("Contribution_Amount", "Line Detail"),
  T("Line_KPI", "Line Detail"), T("Line_Description", "Line Detail"),
  T("Tax_Class", "Line Tax"), N("Tax_Rate_Pct", "Line Tax"), N("Tax_Amount", "Line Tax"), N("Amount_Incl_Tax", "Line Tax"),
  T("Customer_Invoice_No", "Line Claim"), T("Contract_No", "Line Claim"), N("Claim_Amount_Gross", "Line Claim"), N("Claim_Base", "Line Claim"), N("Claim_Tax", "Line Claim"),
  T("Proof_Ref", "Line Claim"), S("Proof_Status", "Line Claim", "PG Proof Status"),
];
/** The only edits to live fields: design §2.2 (envelope = optional fund module) and §2.3 (Plan_Change relabelled). */
export const FIELD_CHANGES = {
  [FLOW]: { Support_Envelope: { required: false } },
  [LINE]: { Plan_Change: { name: "Change Request" } },
};
/** Grant changes (level only; scope kept). */
export const GRANT_CHANGES = [
  { role: "Approver", model: LINE, level: "Editable", why: "the L1 approver is a co-author and edits activity lines (design §2.4 ACT.L1)" },
  { role: "Executive", model: FLOW, level: "Editable", why: "the Executive role is the step actor at ACT.CXL_FIN (finance controller)" },
];

// ── conditions (binary AND/OR, quoted literals, "=" on Selects, NOT(ISBLANK()) on assignee fields) ─────────
const and = (...xs) => (xs.length === 1 ? xs[0] : `AND(${xs[0]}, ${and(...xs.slice(1))})`);
const or = (...xs) => (xs.length === 1 ? xs[0] : `OR(${xs[0]}, ${or(...xs.slice(1))})`);
const not = (x) => `NOT(${x})`;
const eq = (f, v) => `${f} = "${v}"`;
const set = (f) => `NOT(ISBLANK(${f}))`;
const has = (f, v) => `HAS(${f}, "${v}")`;
export const LIVE = not(eq("Activity_Cancelled", "Yes")); // global rule 1 (blank counts as not cancelled)
export const NOT_DED = not(eq("Claim_Source", "Deduction")); // global rule 2 (deduction jump)
const CANCELLED = eq("Activity_Cancelled", "Yes");
const CHANGE = or(has("Finance_Decision", "Claim change"), has("Finance_Decision", "Co-funding change"));
const SLA_APPROVAL = "Approval_SLA_Days * 60 * 24", SLA_DISPUTE = "Dispute_SLA_Days * 60 * 24";
const INITIATOR = ["_created_by", "Initiator"];

/** Per-step permissions: every section explicit (ReadOnly unless listed), then field overrides by field NAME. */
function P({ E = [], H = [], fE = [], fH = [], fR = [] } = {}) {
  const out = {};
  for (const s of ALL_SECTIONS) out[s] = H.includes(s) ? "Hidden" : E.includes(s) ? "Editable" : "ReadOnly";
  for (const f of fE) out[nameOf(f)] = "Editable";
  for (const f of fR) out[nameOf(f)] = "ReadOnly";
  for (const f of fH) out[nameOf(f)] = "Hidden";
  return out;
}
const stamp = (n, sla = true) => [`Level_${n}_Approved_By`, `Level_${n}_Approved_On`, ...(sla ? [`SLA_Breached_L${n}`] : []), "Send_Back_Count"];
const HOLD_FIELDS = ["On_Hold", "Held_By", "Held_At", "Hold_Reason"];
const CLAIM_TOTALS = ["Claim_Total_Gross", "Claim_Base", "Claim_Tax"];
const SB_TARGETS = { 1: ["Request", "Bulk upload"], 2: ["Approval level 1", "Request", "Bulk upload"], 3: ["Approval level 1", "Approval level 2", "Request", "Bulk upload"], 4: ["Approval level 1", "Approval level 2", "Approval level 3", "Request"] };

// step: { stage_code, name, actor?, assignee_fields?, condition?, sla_minutes?, send_back_to? ("Hidden" | [targets] | "default"),
//         reject_visible?, withdraw_hidden?, decision, field_permissions, note }
const step = ({ perm, ...x }) => ({ ...x, field_permissions: P(perm) });
const levelSteps = () => LEVELS.flatMap((n) => [
  step({
    stage_code: `ACT.L${n}`, name: `Approval level ${n}`, assignee_fields: [`Level_${n}_Approver`], condition: and(LIVE, set(`Level_${n}_Approver`)), sla_minutes: SLA_APPROVAL,
    send_back_to: SB_TARGETS[n], decision: ["Approve", "Send back"],
    perm: n === 1 ? { E: [...HEADER, SEC.approvers, SEC.comments], fE: [...stamp(1), ...ROUTING_OUTPUTS] } : { E: [SEC.comments], fE: stamp(n) },
    note: n === 1 ? "Co-author: header, lines (PG Activity Line) and routing are editable; a scope edit re-runs routing in this session (ACT.ROUTE). Stamps Level_1_Approved_By/On on approve." : `Remarks only (plus this level's stamp, SLA flag and send-back counter). The approval re-verifies Routing_JSON against the stored fields and the hash.`,
  }),
  step({
    stage_code: `ACT.L${n}_OD`, name: `Approval level ${n} – overdue`, assignee_fields: [`Level_${n}_Approver`, `Level_${n}_Escalation`], condition: and(LIVE, and(eq(`SLA_Breached_L${n}`, "Yes"), set(`Level_${n}_Approver`))),
    send_back_to: SB_TARGETS[n], decision: ["Approve", "Send back"],
    perm: n === 1 ? { E: [...HEADER, SEC.approvers, SEC.comments], fE: [...stamp(1, false), ...ROUTING_OUTPUTS] } : { E: [SEC.comments], fE: stamp(n, false) },
    note: `Overdue twin of ACT.L${n}: entered when the Deadline Shepherd sets SLA_Breached_L${n} = Yes and submits ACT.L${n} in the presenter's session (P4 F2). Primary plus escalation approvers.`,
  }),
]);

export function tradeActivitySteps() {
  return [
    step({ stage_code: "ACT.REQ", name: "Request", actor: "Trade Marketing", decision: ["Submit"],
      perm: { E: [...HEADER, ...ROUTING, SEC.deduction, SEC.comments], fE: ["Stage_Code", "Funds_Risk_Score"] },
      note: "StartEvent. The UI gate checks the submit rules (§2.4) and runs routing (ACT.ROUTE) in the initiator's session: approver fields, flags, Routing_JSON/hash (P2 F1). The writer sets Claim_Source = Execution (or Deduction for a retroactive item) and Stage_Code = ACT.REQ at create; it leaves Activity_Cancelled blank (the cancel switch reads blank as not cancelled: the first T2.5 smoke test)." }),
    step({ stage_code: "ACT.UPLOAD", name: "Bulk upload", assignee_fields: INITIATOR, condition: and(LIVE, eq("Origin", "Bulk Import")), send_back_to: "Hidden", decision: ["Submit"],
      perm: { E: [...HEADER, ...ROUTING, SEC.deduction, SEC.comments], fE: ["Funds_Risk_Score"] },
      note: "Bulk-imported items land here (created and submitted at Start by the importer, M1). Attach the document reference, edit the full header; routing re-runs on submit." }),
    step({ stage_code: "ACT.PRE", name: "Principal pre-agreement", actor: "Principal", condition: and(LIVE, or(eq("Principal_Checkpoint", "Pre-plan"), eq("Principal_Checkpoint", "Both"))),
      send_back_to: ["Request", "Bulk upload"], decision: ["Agree", "Send back"],
      perm: { E: [SEC.principalAgreement, SEC.comments], H: EXTERNAL_HIDE, fE: ["Send_Back_Count"] },
      note: "Optional three-party arm. The UI filters the Principal queue to the user's own principal." }),
    step({ stage_code: "ACT.FUNDS", name: "Funds review", actor: "Commercial Finance", condition: and(LIVE, eq("Funds_Review_Required", "Yes")),
      send_back_to: ["Request", "Bulk upload"], decision: ["Approve", "Send back"],
      perm: { E: [SEC.funds, SEC.comments], fE: ["Send_Back_Count"] },
      note: "Runs when a matching approval rule has Funds_Mode = Required (routing writes Funds_Review_Required)." }),
    ...levelSteps(),
    step({ stage_code: "ACT.PRINCIPAL", name: "Principal approval", actor: "Principal", condition: and(LIVE, eq("Principal_Approval_Required", "Yes")), send_back_to: "Hidden", decision: ["Approve", "Dispute"],
      perm: { E: [SEC.principal, SEC.comments], H: EXTERNAL_HIDE },
      note: "Principal_Mode decides (routing writes Principal_Approval_Required). Dispute = Principal_Decision Dispute with a reason → ACT.PRINCIPAL_RET." }),
    step({ stage_code: "ACT.PRINCIPAL_RET", name: "Returned by principal", assignee_fields: INITIATOR, condition: and(LIVE, and(eq("Principal_Approval_Required", "Yes"), eq("Principal_Decision", "Dispute"))),
      send_back_to: "Hidden", decision: ["Resubmit"],
      perm: { E: [...HEADER, ...ROUTING, SEC.cancellation, SEC.comments] },
      note: "Edit and resubmit; routing re-runs, then the goto runs the full chain from ACT.L1. A principal return keeps Principal_Approval_Required = Yes, so the principal who disputed closes the loop (and the goto cannot spin)." }),
    step({ stage_code: "ACT.APPROVED", name: "Approved", assignee_fields: [...INITIATOR, "Level_1_Approver"], condition: and(LIVE, not(eq("Origin", "Retroactive"))), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Confirm"],
      perm: { E: [SEC.terms, SEC.cancellation, SEC.deduction, SEC.comments], fE: ["Activity_Status", "Revision_Round", "Revision_Scope", "Revise_Requested", "Proof_Due_Date", "Readiness_Required", ...HOLD_FIELDS] },
      note: "Agreement issued (F5 terms; Agreement_Issued = Yes), notifications, Activity_Status Confirmed In Progress or On Hold By Customer. The Deadline Shepherd confirms at the start date. Revise (Change Request, requester = initiator or L1 of record, M1): Revise_Requested = Yes → goto ACT.L1; the next arrival here sets it back to No." }),
    step({ stage_code: "ACT.ACCEPT", name: "Customer acceptance", actor: "Retail Partner", condition: and(LIVE, and(NOT_DED, eq("Customer_Engagement", "Portal"))), send_back_to: ["Approved"], withdraw_hidden: true, decision: ["Accept", "Send back"],
      perm: { E: [SEC.acceptance, SEC.comments], H: EXTERNAL_HIDE, fE: ["Activity_Status", "Hold_Reason", "Send_Back_Count"] },
      note: "Optional (Customer_Engagement = Portal). The UI filters the Retail Partner queue to the user's own account." }),
    step({ stage_code: "ACT.READY", name: "Readiness", actor: "Retail Partner", assignee_fields: INITIATOR, condition: and(LIVE, and(NOT_DED, eq("Readiness_Required", "Yes"))), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Confirm ready"],
      perm: { E: [SEC.execution, SEC.comments], H: EXTERNAL_HIDE, fE: ["Activity_Status", "Hold_Reason"] },
      note: "Optional (Readiness_Required, set at ACT.APPROVED from the readiness window). Field + AppRole assignees (P3)." }),
    step({ stage_code: "ACT.HOLD", name: "On hold", assignee_fields: [...INITIATOR, "Level_1_Approver"], condition: and(LIVE, and(NOT_DED, eq("Activity_Status", "On Hold By Customer"))), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Resume"],
      perm: { E: [SEC.cancellation, SEC.deduction, SEC.comments], fE: ["Activity_Status", "Proof_Due_Date", ...HOLD_FIELDS] },
      note: "Resume = Activity_Status Confirmed In Progress, then submit." }),
    step({ stage_code: "ACT.EXEC", name: "Execution", assignee_fields: [...INITIATOR, "Level_1_Approver"], condition: and(LIVE, NOT_DED), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Submit proof"],
      perm: { E: [SEC.execution, SEC.cancellation, SEC.deduction, SEC.comments], fE: ["Proof_Due_Date", "Proof_Overdue", ...CLAIM_TOTALS] },
      note: "Line claims on PG Activity Line; the header claim totals are their sums. Proof_Due_Date = end date + proof.graceDays. The Deadline Shepherd sets Proof_Overdue = Yes and submits when the date passes (→ ACT.EXEC_LATE)." }),
    step({ stage_code: "ACT.EXEC_LATE", name: "Execution – proof overdue", assignee_fields: [...INITIATOR, "Level_1_Approver"], condition: and(LIVE, and(NOT_DED, eq("Proof_Overdue", "Yes"))), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Submit proof"],
      perm: { E: [SEC.execution, SEC.cancellation, SEC.deduction, SEC.comments], fE: CLAIM_TOTALS },
      note: "Same as Execution; the claim cap applies." }),
    step({ stage_code: "ACT.FIN", name: "Finance review", actor: "Claims Analyst", condition: LIVE, send_back_to: "Hidden", withdraw_hidden: true, decision: ["Submit decision"],
      perm: { E: [SEC.finance, SEC.settlement, SEC.deduction, SEC.comments] },
      note: "Finance_Decision (multi-select) drives the rework branches; Send to posting goes on to posting approval. Cofunding_Initial is snapshotted on first entry. The directory-preferred reviewer is Finance_Reviewer (queue ordering only)." }),
    {
      name: "Finance rework", stage_code: null,
      note: "Parallel: one arm per rework decision; arms whose condition is false are skipped (P6). Then the goto returns to finance review unless the decision is Send to posting.",
      branches: [
        { name: "Proof arm", steps: [step({ stage_code: "ACT.FIN_PROOF", name: "Proof rework", assignee_fields: INITIATOR, condition: and(LIVE, has("Finance_Decision", "Insufficient proof")), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Submit"],
          perm: { E: [SEC.execution, SEC.comments], fE: CLAIM_TOTALS }, note: "Re-attach proof per line." })] },
        { name: "Master data arm", steps: [step({ stage_code: "ACT.FIN_MD", name: "Master data rework", assignee_fields: [...INITIATOR, "Level_1_Approver"], condition: and(LIVE, has("Finance_Decision", "Master data correction")), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Submit"],
          perm: { E: [...HEADER, SEC.comments] }, note: "Fix the master-data fields; bounce checks re-run." })] },
        { name: "Re-approval arm", steps: [
          step({ stage_code: "ACT.FIN_RET", name: "Finance return", assignee_fields: INITIATOR, condition: and(LIVE, CHANGE), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Submit"],
            perm: { E: [SEC.comments], fE: ["Principal_Cofunding_Pct", ...CLAIM_TOTALS, "Reapproval_R3_Required", "Reapproval_R4_Required", "Principal_Acceptance_Required"] },
            note: "Edit co-funding and line claims; services set Reapproval_R3_Required (co-funding ≠ 100, or 100 with no principal workspace) and Reapproval_R4_Required (co-funding ≠ 100)." }),
          ...LEVELS.map((n) => step({
            stage_code: `ACT.R${n}`, name: `Re-approval ${n}`, assignee_fields: [`Level_${n}_Approver`],
            condition: and(LIVE, and(CHANGE, n <= 2 ? set(`Level_${n}_Approver`) : and(eq(`Reapproval_R${n}_Required`, "Yes"), set(`Level_${n}_Approver`)))),
            send_back_to: [...LEVELS.slice(0, n - 1).map((k) => `Re-approval ${k}`), "Finance return"], withdraw_hidden: true, decision: ["Approve", "Send back"],
            perm: { E: [SEC.comments], fE: ["Send_Back_Count"] },
            note: n <= 2 ? `Level ${n} of record, if one exists. Remarks only.` : `Level ${n} of record when Reapproval_R${n}_Required = Yes. Remarks only. No overdue twin (D24).`,
          })),
        ] },
      ],
    },
    step({ stage_code: "ACT.POST_APPR", name: "Posting approval", actor: "Commercial Finance", condition: LIVE, send_back_to: ["Finance review"], withdraw_hidden: true, decision: ["Approve", "Send back"],
      perm: {},
      note: "Read-only. On entry the posting split is parked (PG Settlement / PG Posting Line dataforms); Approve posts. Send back returns to finance review. The Settler never acts here." }),
    step({ stage_code: "ACT.ERP", name: "ERP posting", actor: "Commercial Finance", condition: LIVE, send_back_to: "Hidden", withdraw_hidden: true, decision: ["Complete"],
      perm: { E: [SEC.settlement, SEC.comments], fE: ["ERP_Status", "Posting_Set", "Principal_Acceptance_Required", "Dispute_Approver", "Dispute_Extra_Approver"] },
      note: "Completes when ERP references return (simulated). Services resolve Dispute_Approver (L3 of record, else the cancel-style fallback chain) and Dispute_Extra_Approver (L4 of record, else fallback) here, before the principal can dispute." }),
    step({ stage_code: "ACT.P_ACCEPT", name: "Principal acceptance", actor: "Principal", condition: and(LIVE, eq("Principal_Acceptance_Required", "Yes")), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Accept", "Dispute"],
      perm: { E: [SEC.proof, SEC.comments], H: EXTERNAL_HIDE.filter((s) => s !== SEC.finance), fR: ["Dispute_Response"], fH: ["Dispute_Approver", "Dispute_Extra_Approver", "Margin_Pct", "Recovery_Method", "Fund_Check", "Fund_Available_At_Check", "Finance_Comments"] },
      note: "Accept, or Dispute with a reason; PG Dispute Route gives Dispute_Route_To, Requires_Extra_Approval and Dispute_SLA_Days (external roles read it)." }),
    ...[["ACT.P_DISPUTE", "Dispute review – finance", "Finance", { actor: "Commercial Finance" }],
      ["ACT.P_DISPUTE_INIT", "Dispute review – initiator", "Initiator", { assignee_fields: INITIATOR }],
      ["ACT.P_DISPUTE_L3", "Dispute review – level 3", "Level 3", { assignee_fields: ["Dispute_Approver"] }]].map(([code, name, route, who]) => step({
      stage_code: code, name, ...who, sla_minutes: SLA_DISPUTE, send_back_to: "Hidden", withdraw_hidden: true, decision: ["Dispute settled"],
      condition: and(LIVE, and(eq("Principal_Acceptance", "Dispute"), who.assignee_fields?.includes("Dispute_Approver") ? and(eq("Dispute_Route_To", route), set("Dispute_Approver")) : eq("Dispute_Route_To", route))),
      perm: { E: [SEC.comments], fE: ["Dispute_Response"] },
      note: `Dispute_Route_To = ${route}. SLA from Dispute_SLA_Days (check-v2 #42: a deadline the Deadline Shepherd reads; no overdue twin, D24).${route === "Level 3" ? " With Dispute_Approver blank the step would be skipped, so services refuse a Level 3 route with nobody resolved and route it to Finance." : ""}`,
    })),
    step({ stage_code: "ACT.P_DISPUTE_EXTRA", name: "Dispute extra approval", assignee_fields: ["Dispute_Extra_Approver"], sla_minutes: SLA_DISPUTE, send_back_to: "Hidden", withdraw_hidden: true, decision: ["Approve the settlement"],
      condition: and(LIVE, and(eq("Principal_Acceptance", "Dispute"), and(eq("Requires_Extra_Approval", "Yes"), set("Dispute_Extra_Approver")))),
      perm: { E: [SEC.comments], fE: ["Dispute_Response"] },
      note: "Requires_Extra_Approval = Yes. Then the goto returns to principal acceptance." }),
    step({ stage_code: "ACT.REVIEW", name: "Review", assignee_fields: INITIATOR, condition: and(LIVE, eq("Review_Required", "Yes")), send_back_to: "Hidden", withdraw_hidden: true, decision: ["Close review"],
      perm: { E: [SEC.review, SEC.comments] },
      note: "Optional (Review_Required). Uplift, scorecard, Next-Cycle Planner." }),
    step({ stage_code: "ACT.CXL_FIN", name: "Cancellation – finance controller", actor: "Executive", condition: and(CANCELLED, and(eq("Agreement_Issued", "Yes"), eq("Cancel_Phase", "After end"))),
      send_back_to: "default", withdraw_hidden: true, decision: ["Approve", "Reverse"],
      perm: { E: [SEC.cancellation, SEC.comments], fE: ["Send_Back_Count"] },
      note: "Cancelled, agreement issued, end date passed. Reverse = Activity_Cancelled No + send back to Cancel_Raised_Stage (the target is dynamic, so send-back keeps the platform default: any passed step)." }),
    step({ stage_code: "ACT.CXL_L3", name: "Cancellation – level 3", assignee_fields: ["Cancel_Approver"], condition: and(CANCELLED, and(eq("Agreement_Issued", "Yes"), set("Cancel_Approver"))),
      send_back_to: "default", withdraw_hidden: true, decision: ["Approve", "Reverse"],
      perm: { E: [SEC.cancellation, SEC.comments], fE: ["Send_Back_Count"] },
      note: "Cancel_Approver resolved when the cancel is raised (L3 of record → directory L3 → highest level above L1 → routing.fallbackPosition → Admin queue). Approve writes Cancel_Final_Actor = the approver." }),
    step({ stage_code: "ACT.CANCELLED", name: "Cancelled", assignee_fields: ["Cancel_Final_Actor"], condition: and(CANCELLED, set("Cancel_Final_Actor")), send_back_to: "Hidden", reject_visible: true, withdraw_hidden: true, decision: ["Reject (with the reason)"],
      perm: { E: [SEC.comments], fE: ["Stage_Code"] },
      note: "The UI writes Stage_Code = ACT.CANCELLED and rejects in the same session with the reason, so the native status is Rejected (P7). Fallback: submit → Completed with Stage_Code ACT.CANCELLED." }),
    { stage_code: "ACT.DONE", name: "Completed", note: "EndEvent." },
  ];
}

export function tradeActivityGotos() {
  return [
    { name: "Back to approval level 1 after principal return", after: "Returned by principal", target: "Approval level 1", condition: and(LIVE, and(eq("Principal_Approval_Required", "Yes"), eq("Principal_Decision", "Dispute"))), stage_note: "ACT.PRINCIPAL_RET → ACT.L1 (full chain); the next ACT.PRINCIPAL overwrites Principal_Decision" },
    { name: "Back to approval level 1 for revision", after: "Approved", target: "Approval level 1", condition: and(LIVE, eq("Revise_Requested", "Yes")), stage_note: "ACT.APPROVED → ACT.L1 (revise); the next ACT.APPROVED writes Revise_Requested = No" },
    { name: "Back to finance review", after: "Finance rework", target: "Finance review", condition: and(LIVE, not(has("Finance_Decision", "Send to posting"))), stage_note: "rework arms → ACT.FIN unless Send to posting (P6)" },
    { name: "Back to principal acceptance", after: "Dispute extra approval", target: "Principal acceptance", condition: and(LIVE, and(eq("Principal_Acceptance_Required", "Yes"), eq("Principal_Acceptance", "Dispute"))), stage_note: "ACT.P_DISPUTE* → ACT.P_ACCEPT; the principal re-decides" },
  ];
}

/** Stage codes ↔ neutral native step names: equal to the app's PG Stage Map (app/src/seed/stageMap.ts). */
export const EXPECTED_STAGES = {
  "ACT.REQ": "Request", "ACT.UPLOAD": "Bulk upload", "ACT.PRE": "Principal pre-agreement", "ACT.FUNDS": "Funds review",
  ...Object.fromEntries(LEVELS.flatMap((n) => [[`ACT.L${n}`, `Approval level ${n}`], [`ACT.L${n}_OD`, `Approval level ${n} – overdue`]])),
  "ACT.PRINCIPAL": "Principal approval", "ACT.PRINCIPAL_RET": "Returned by principal", "ACT.APPROVED": "Approved", "ACT.ACCEPT": "Customer acceptance", "ACT.READY": "Readiness",
  "ACT.HOLD": "On hold", "ACT.EXEC": "Execution", "ACT.EXEC_LATE": "Execution – proof overdue", "ACT.FIN": "Finance review", "ACT.FIN_PROOF": "Proof rework",
  "ACT.FIN_MD": "Master data rework", "ACT.FIN_RET": "Finance return", ...Object.fromEntries(LEVELS.map((n) => [`ACT.R${n}`, `Re-approval ${n}`])),
  "ACT.POST_APPR": "Posting approval", "ACT.ERP": "ERP posting", "ACT.P_ACCEPT": "Principal acceptance", "ACT.P_DISPUTE": "Dispute review – finance",
  "ACT.P_DISPUTE_INIT": "Dispute review – initiator", "ACT.P_DISPUTE_L3": "Dispute review – level 3", "ACT.P_DISPUTE_EXTRA": "Dispute extra approval", "ACT.REVIEW": "Review",
  "ACT.DONE": "Completed", "ACT.CXL_FIN": "Cancellation – finance controller", "ACT.CXL_L3": "Cancellation – level 3", "ACT.CANCELLED": "Cancelled",
};
/** Steps outside the cancel switch (rule 1) and the steps that also need the deduction jump (rule 2). */
export const CANCEL_STEPS = new Set(["ACT.CXL_FIN", "ACT.CXL_L3", "ACT.CANCELLED"]);
export const DEDUCTION_JUMP = new Set(["ACT.ACCEPT", "ACT.READY", "ACT.HOLD", "ACT.EXEC", "ACT.EXEC_LATE"]);
/** Steps where the approvers of record / routing outputs may be written (routing runs there: P2 F1). */
export const ROUTING_STEPS = new Set(["ACT.REQ", "ACT.UPLOAD", "ACT.L1", "ACT.L1_OD", "ACT.PRINCIPAL_RET"]);

// ── step walking helpers ───────────────────────────────────────────────────────────────────────────────────
/** Every step spec in graph order (branch steps inlined), with `branch` set for steps inside the parallel. */
export function flatSteps(steps) {
  const out = [];
  for (const s of steps) {
    if (s.branches) for (const b of s.branches) for (const x of b.steps) out.push({ ...x, branch: `${s.name} / ${b.name}` });
    else out.push(s);
  }
  return out;
}

/** The workflow-ext spec for the graph, derived from the IR steps (single source). */
export function extOf(form) {
  const steps = flatSteps(form.workflow.steps);
  const tasks = steps.slice(1, -1).filter((s) => !s.branches); // UserTasks (Start and End excluded)
  const ext = { assignees: {}, sla: {}, gotos: form.workflow.gotos || [], buttons: { Reject: {}, Withdraw: {} }, sendBack: {} };
  for (const s of tasks) {
    if (s.assignee_fields?.length) ext.assignees[s.name] = s.assignee_fields.map((field) => ({ field }));
    if (s.sla_minutes) ext.sla[s.name] = s.sla_minutes;
    ext.buttons.Reject[s.name] = s.reject_visible ? null : "Hidden";
    if (s.withdraw_hidden) ext.buttons.Withdraw[s.name] = "Hidden";
    if (s.send_back_to !== undefined) ext.sendBack[s.name] = s.send_back_to === "default" ? null : s.send_back_to;
  }
  return ext;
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
  const flow = ir.forms.find((f) => f.name === FLOW), line = ir.forms.find((f) => f.name === LINE);
  if (!flow || !line) throw new Error("PG Promotion / PG Promotion Line missing from the IR");
  for (const [f, adds] of [[flow, HEADER_FIELDS], [line, LINE_FIELDS]])
    for (const a of adds) if (!f.fields.some((x) => x.id === a.id)) { f.fields.push(structuredClone(a)); changes.push(`${f.name} + ${a.id}:${a.type}${a.section ? ` [${a.section}]` : ""}`); }
  for (const [fn, chg] of Object.entries(FIELD_CHANGES)) {
    const f = ir.forms.find((x) => x.name === fn);
    for (const [id, props] of Object.entries(chg)) {
      const fld = f.fields.find((x) => x.id === id);
      if (!fld) throw new Error(`${fn}.${id} missing`);
      for (const [k, v] of Object.entries(props)) {
        if (k === "required" && v === false) { if (fld.required) { delete fld.required; changes.push(`${fn}.${id} optional`); } }
        else if (fld[k] !== v) { changes.push(`${fn}.${id} ${k}: ${J(fld[k])} → ${J(v)}`); fld[k] = v; }
      }
    }
  }
  for (const f of [flow, line]) if (f.displayName !== DISPLAY[f.name]) { f.displayName = DISPLAY[f.name]; changes.push(`${f.name} displayName ${DISPLAY[f.name]}`); }
  const wf = { steps: tradeActivitySteps(), gotos: tradeActivityGotos() };
  if (J(flow.workflow) !== J(wf)) { flow.workflow = wf; changes.push(`${FLOW} workflow → ${flatSteps(wf.steps).length} steps (+1 parallel), ${wf.gotos.length} gotos`); }
  flow.description = "The trade activity (display name PG Trade Activity; id kept): request, role assignment, approvals L1–L4 with overdue twins, principal approval, agreement, execution and proof, finance review with rework and re-approval, posting, principal acceptance with routed disputes, review, cancellation. Stage codes ↔ steps: runs/promotion-governance/TRADE-ACTIVITY.md.";
  for (const g of GRANT_CHANGES) {
    const p = ir.permissions.find((x) => x.role === g.role && x.model === g.model);
    if (!p) throw new Error(`grant ${g.role} -> ${g.model} missing`);
    if (p.level !== g.level) { changes.push(`grant ${g.role} -> ${g.model} ${p.level} → ${g.level}`); p.level = g.level; p.intent = `T2.1: ${g.why}`; }
    const row = ir.security?.matrix?.[g.model];
    if (row && !String(row[g.role]).startsWith(g.level)) row[g.role] = `${g.level} (T2.1: ${g.why})`;
  }
  // documentation blocks (not read by the builder)
  if (ir.workflow_meta?.sections_contract) ir.workflow_meta.sections_contract[FLOW] = [...ALL_SECTIONS];
  if (Array.isArray(ir.workflow_meta?.conditions)) {
    ir.workflow_meta.conditions = ir.workflow_meta.conditions.filter((c) => c.flow !== FLOW);
    ir.workflow_meta.conditions.unshift({ flow: FLOW, step: "(all PG Trade Activity steps)", condition: "see runs/promotion-governance/TRADE-ACTIVITY.md", why: "rebase T2.1: binary AND/OR, \"=\" on Selects, NOT(ISBLANK()) on every field assignee; applied with the workflow-ext function-category fix (probes P3b, P6)" });
  }
  ir.architecture.rebase_t21 = {
    date: "2026-10-05",
    summary: "PG Promotion → PG Trade Activity (display name; id kept): §2.2 fields appended (optional; UI-enforced required), the full §2.4 graph (Phase 3–4 steps included) with field assignees, conditions, overdue twins, gotos, send-back targets, per-step permissions, Reject only at ACT.CANCELLED. PG Promotion Line → PG Activity Line fields. Not published in T2.1.",
    contract: "runs/promotion-governance/TRADE-ACTIVITY.md",
    ir: "tooling/kf/rebase-t21-ir.mjs",
    plan: "tooling/kf/apply-rebase-t21.mjs (offline + read-only dry run; publish is T2.5 after the retire procedure)",
  };
  return changes;
}

// ── build: engine + displayName + workflow-ext ─────────────────────────────────────────────────────────────
export function flowIrOf(ir) {
  const x = structuredClone(ir);
  x.automations = []; x.pages = []; delete x.integration_notes; x.permissions = [];
  return normalizeIR({ ...x, app: { ...(x.app || {}), id: APP_ID } });
}
/** Build every flow artifact; display names on model + shell; the trade activity gets the workflow-ext pass. */
export function buildAll(ir, { ext = true } = {}) {
  const { artifacts } = buildApp(flowIrOf(ir), { pageMode: "none" });
  for (const f of ir.forms) if (f.displayName) {
    const a = artifacts.find((x) => x.id === (f.id || slugId(f.name)));
    if (a) { a.blob[a.id].Name = f.displayName; a.shell.Name = f.displayName; }
  }
  const form = ir.forms.find((f) => f.name === FLOW);
  const ta = artifacts.find((a) => a.id === FLOW_ID);
  const extLog = ext && form?.workflow?.gotos ? applyExt(ta.blob, extOf(form)) : null;
  return { artifacts, ta, extLog };
}

// ── graph checks on the built (and ext-applied) draft blob ────────────────────────────────────────────────
const vals = (b) => Object.values(b).filter((x) => x && typeof x === "object");
export function effectivePerms(blob, actId) {
  const out = {};
  for (const pid of blob[actId]?.["Activity::Permission"] || []) {
    const p = blob[pid];
    const col = blob[p?.Column];
    if (!col || col.Type === "Button") continue;
    const label = col.Type === "Section" ? `§${col.Name}` : blob[(col["Column::Field"] || [])[0]]?.Id;
    if (label) out[label] = p.Permission;
  }
  return out;
}
export function checkGraph(blob, form) {
  const problems = [];
  const acts = vals(blob).filter((a) => a.Kind === "Activity");
  const byName = new Map(acts.map((a) => [a.Name, a]));
  const steps = flatSteps(form.workflow.steps);
  const fieldsById = new Map(vals(blob).filter((f) => f.Kind === "Field").map((f) => [f.Id, f]));
  // stage codes ↔ names
  const codes = steps.map((s) => s.stage_code);
  if (new Set(codes).size !== codes.length) problems.push("duplicate stage codes");
  for (const [code, nm] of Object.entries(EXPECTED_STAGES)) {
    const s = steps.find((x) => x.stage_code === code);
    if (!s) problems.push(`${code}: no step`);
    else if (s.name !== nm) problems.push(`${code}: step "${s.name}" is not the stage map's native name "${nm}"`);
  }
  for (const s of steps) if (!EXPECTED_STAGES[s.stage_code]) problems.push(`step "${s.name}": stage code ${s.stage_code} not in the stage map`);
  // node types
  const startEnd = [steps[0].name, steps[steps.length - 1].name];
  if (byName.get(startEnd[0])?.NodeType !== "StartEvent") problems.push("first step is not the StartEvent");
  if (byName.get(startEnd[1])?.NodeType !== "EndEvent") problems.push("last step is not the EndEvent");
  const tasks = steps.slice(1, -1);
  for (const s of tasks) {
    const a = byName.get(s.name);
    if (!a) { problems.push(`${s.stage_code}: activity "${s.name}" not built`); continue; }
    if (a.NodeType !== "UserTask") problems.push(`${s.stage_code}: NodeType ${a.NodeType}`);
    // condition compiled exactly (the engine degrades a failed compile to UNCONDITIONAL silently)
    const ex = blob[(a["Activity::Expression"] || [])[0]];
    if (s.condition) {
      if (!ex || ex.ExpressionStr !== s.condition || !ex["Expression::Node"]?.length) problems.push(`${s.stage_code}: condition not compiled (${s.condition})`);
    } else if (ex) problems.push(`${s.stage_code}: unexpected condition ${ex.ExpressionStr}`);
    // global rules
    if (!CANCEL_STEPS.has(s.stage_code) && !String(s.condition || "").includes(LIVE)) problems.push(`${s.stage_code}: missing the cancel switch ${LIVE}`);
    if (CANCEL_STEPS.has(s.stage_code) && !String(s.condition || "").startsWith(`AND(${CANCELLED}`)) problems.push(`${s.stage_code}: must run only when cancelled`);
    if (DEDUCTION_JUMP.has(s.stage_code) && !String(s.condition || "").includes(NOT_DED)) problems.push(`${s.stage_code}: missing the deduction jump ${NOT_DED}`);
    // assignees: ≥1 resource, and one that can never be blank (AppRole, _created_by, or a field the condition proves set)
    const res = (a["Activity::Resource"] || []).map((id) => blob[id]).filter(Boolean);
    if (!res.length) problems.push(`${s.stage_code}: no assignee`);
    for (const r of res.filter((r) => r.ValueType === "Field")) if (r.Field !== "_created_by" && !fieldsById.has(r.Field)) problems.push(`${s.stage_code}: assignee field ${r.Field} missing`);
    for (const r of res.filter((r) => r.ValueType === "Field" && r.Field !== "_created_by")) {
      const t = fieldsById.get(r.Field)?.Type;
      if (!["User", "MultiUser"].includes(t)) problems.push(`${s.stage_code}: assignee field ${r.Field} is ${t}`);
    }
    const anchored = res.some((r) => r.ValueType === "AppRole" || r.Field === "_created_by" || String(s.condition || "").includes(`NOT(ISBLANK(${r.Field}))`));
    if (res.length && !anchored) problems.push(`${s.stage_code}: every assignee may be blank (needs NOT(ISBLANK(<field>)) — probe P3: a blank field refuses the submit)`);
    if (s.actor && !res.some((r) => r.ValueType === "AppRole" && r.DisplayValue === s.actor)) problems.push(`${s.stage_code}: role ${s.actor} not assigned`);
    for (const f of s.assignee_fields || []) if (!res.some((r) => r.ValueType === "Field" && r.Field === f)) problems.push(`${s.stage_code}: field assignee ${f} missing`);
    // SLA
    const sla = blob[(a["ActivityDefaultSLA::SLA"] || [])[0]];
    const slaStr = sla ? blob[(sla["SLA::Expression"] || [])[0]]?.ExpressionStr : undefined;
    if ((s.sla_minutes || undefined) !== slaStr) problems.push(`${s.stage_code}: SLA ${slaStr} vs ${s.sla_minutes}`);
  }
  // AND / OR binary; function categories and comparisons already re-homed
  for (const n of vals(blob).filter((n) => n.Kind === "Node" && n.Type === "Function" && /^(AND|OR)$/.test(n.Value))) if ((n["Node::Node"] || []).length !== 2) problems.push(`${n.Value} node ${n.Id} has ${(n["Node::Node"] || []).length} arguments`);
  const probe = structuredClone(blob);
  const unfixed = fixFunctionCategories(probe) + fixComparisonCategory(probe);
  if (unfixed) problems.push(`${unfixed} function/comparison node(s) not re-homed`);
  // buttons
  const row = blob[blob[blob.Root]?.["Button::Row"]?.[0]];
  const cols = [...(row?.["Row::Column"] || []), ...(row?.["Initiator::Column"] || [])].map((id) => blob[id]).filter(Boolean);
  const perm = (colName, act) => (cols.find((c) => c.Name === colName)?.["Column::Permission"] || []).map((p) => blob[p]).find((p) => p?.Activity === act.Id);
  for (const s of tasks) {
    const a = byName.get(s.name);
    if (!a) continue;
    const rj = perm("Reject", a);
    if (s.reject_visible ? rj : rj?.Permission !== "Hidden") problems.push(`${s.stage_code}: Reject ${s.reject_visible ? "must be shown" : "must be Hidden"}`);
    const wd = perm("Withdraw", a);
    if (!!s.withdraw_hidden !== (wd?.Permission === "Hidden")) problems.push(`${s.stage_code}: Withdraw ${s.withdraw_hidden ? "must be Hidden" : "must be shown"}`);
    const sb = perm("Send back", a);
    if (s.send_back_to === "Hidden" && sb?.Permission !== "Hidden") problems.push(`${s.stage_code}: Send back must be Hidden`);
    if (s.send_back_to === "default" && sb) problems.push(`${s.stage_code}: Send back must keep the default`);
    if (Array.isArray(s.send_back_to)) {
      const targets = (sb?.["Permission::SendBackActivity"] || []).map((id) => blob[blob[id]?.Activity]?.Name);
      if (!sb?.IsSendbackEnabled || J([...targets].sort()) !== J([...s.send_back_to].sort())) problems.push(`${s.stage_code}: send-back targets ${J(targets)} vs ${J(s.send_back_to)}`);
    }
  }
  // gotos
  const gotos = acts.filter((a) => a.NodeType === "GotoTask");
  if (gotos.length !== form.workflow.gotos.length) problems.push(`${gotos.length} GotoTask(s), expected ${form.workflow.gotos.length}`);
  for (const g of form.workflow.gotos) {
    const a = byName.get(g.name), t = byName.get(g.target);
    if (!a || !t || a.Goto !== t.Id || !(t["Goto::Activity"] || []).includes(a.Id)) { problems.push(`goto "${g.name}" not wired`); continue; }
    const ex = blob[(a["Activity::Expression"] || [])[0]];
    if (!ex || ex.ExpressionStr !== g.condition || !ex["Expression::Node"]?.length) problems.push(`goto "${g.name}": condition not compiled`);
    if (!g.condition.includes(LIVE)) problems.push(`goto "${g.name}": missing the cancel switch`);
  }
  // per-step permissions, as compiled (effective levels per section §Name and per field id)
  const pOf = (code) => { const s = steps.find((x) => x.stage_code === code); return s && byName.get(s.name) ? effectivePerms(blob, byName.get(s.name).Id) : {}; };
  const editable = (code) => Object.entries(pOf(code)).filter(([, v]) => v === "Editable" || v === "Mandatory").map(([k]) => k);
  const sectionFields = (sec) => [...fieldsById.values()].filter((f) => blob[blob[f.Column]?.Row]?.Column && blob[blob[blob[f.Column].Row].Column]?.Name === sec).map((f) => f.Id);
  const control = [SEC.approvers, SEC.checkpoints, SEC.record, SEC.control, SEC.cancellation].flatMap((s) => [`§${s}`, ...sectionFields(s)]);
  if (Object.values(pOf("ACT.REQ")).includes("Mandatory") || steps.some((s) => Object.values(s.field_permissions || {}).includes("Mandatory"))) problems.push("a Mandatory permission (D22: unwritable over REST)");
  const l1 = editable("ACT.L1");
  for (const s of HEADER) if (!l1.includes(`§${s}`)) problems.push(`ACT.L1 (co-author) cannot edit ${s}`);
  for (const code of ["ACT.L1", "ACT.L1_OD"]) {
    const ed = editable(code);
    const open = ed.filter((k) => k === `§${SEC.checkpoints}` || ["Principal_Checkpoint", "Customer_Engagement", "Readiness_Required", "Review_Required", "Principal_Acceptance_Required"].includes(k));
    if (open.length) problems.push(`${code}: Checkpoints beyond the routing outputs are editable (${open.join(", ")})`);
    for (const f of ROUTING_OUTPUTS) if (!ed.includes(f)) problems.push(`${code}: the routing output ${f} is not editable (an L1 scope edit re-routes into it)`);
  }
  for (const code of ["ACT.L2", "ACT.L3", "ACT.L4", "ACT.L2_OD", "ACT.L3_OD", "ACT.L4_OD", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"]) {
    const n = code.match(/\d/)[0];
    const allowed = new Set([`§${SEC.comments}`, "Remarks", "Send_Back_Count", ...(code.startsWith("ACT.R") ? [] : [`Level_${n}_Approved_By`, `Level_${n}_Approved_On`, `SLA_Breached_L${n}`])]);
    const extra = editable(code).filter((k) => !allowed.has(k));
    if (extra.length) problems.push(`${code} (Remarks only) can edit ${extra.slice(0, 5).join(", ")}`);
  }
  if (editable("ACT.POST_APPR").length) problems.push(`ACT.POST_APPR is not read-only: ${editable("ACT.POST_APPR").slice(0, 5).join(", ")}`);
  const routingFields = [SEC.approvers, SEC.checkpoints].flatMap((s) => [`§${s}`, ...sectionFields(s)]);
  for (const s of tasks) {
    const ed = editable(s.stage_code);
    const routingEd = ed.filter((k) => routingFields.includes(k) && !["Readiness_Required", "Principal_Acceptance_Required"].includes(k));
    if (routingEd.length && !ROUTING_STEPS.has(s.stage_code)) problems.push(`${s.stage_code}: routing fields editable outside the routing steps (${routingEd.slice(0, 4).join(", ")})`);
    if (/^ACT\.(L[2-4](_OD)?|R[1-4]|FUNDS|PRE|PRINCIPAL|POST_APPR)$/.test(s.stage_code)) {
      const ctl = ed.filter((k) => control.includes(k) && !/^(Level_\d_Approved_(By|On)|SLA_Breached_L\d|Send_Back_Count)$/.test(k));
      if (ctl.length) problems.push(`${s.stage_code}: control fields editable at an approval step (${ctl.slice(0, 4).join(", ")})`);
    }
  }
  // engine validators + draft hygiene
  for (const i of [...validateBlob({ label: FLOW_ID, blob }), ...checkHygiene(blob, FLOW_ID)].filter((i) => i.level === "error")) problems.push(`${i.code}: ${i.msg}`);
  return problems;
}

// ── TRADE-ACTIVITY.md (the app team's contract), generated from the IR ─────────────────────────────────────
export function renderDoc(ir) {
  const flow = ir.forms.find((f) => f.name === FLOW), line = ir.forms.find((f) => f.name === LINE);
  const steps = flatSteps(flow.workflow.steps);
  const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");
  const who = (s) => [s.actor ? `role ${s.actor}` : null, ...(s.assignee_fields || []).map((f) => (f === "_created_by" ? "creator (`_created_by`)" : `field \`${f}\``))].filter(Boolean).join(" + ") || "—";
  const sb = (s) => (s.send_back_to === undefined ? "—" : s.send_back_to === "Hidden" ? "hidden" : s.send_back_to === "default" ? "shown (any passed step)" : s.send_back_to.join(", "));
  const btn = (s) => [s.reject_visible ? "Reject shown" : null, s.withdraw_hidden ? "Withdraw hidden" : null].filter(Boolean).join("; ") || "—";
  const permSummary = (s) => {
    const e = Object.entries(s.field_permissions || {});
    const sec = (lvl) => e.filter(([k, v]) => v === lvl && ALL_SECTIONS.includes(k)).map(([k]) => k);
    const fld = (lvl) => e.filter(([k, v]) => v === lvl && !ALL_SECTIONS.includes(k)).map(([k]) => k.replace(/ /g, "_"));
    const parts = [];
    if (sec("Editable").length) parts.push(`**Edit:** ${sec("Editable").join(", ")}`);
    if (fld("Editable").length) parts.push(`**Edit fields:** ${fld("Editable").join(", ")}`);
    if (sec("Hidden").length) parts.push(`**Hidden:** ${sec("Hidden").join(", ")}`);
    if (fld("Hidden").length) parts.push(`**Hidden fields:** ${fld("Hidden").join(", ")}`);
    if (fld("ReadOnly").length) parts.push(`**Read-only fields:** ${fld("ReadOnly").join(", ")}`);
    return parts.join("<br>") || "Read-only (every section)";
  };
  const L = [];
  L.push("# PG Trade Activity — backend contract (rebase T2.1)", "");
  L.push("Generated by `node tooling/kf/rebase-t21-ir.mjs --doc` from `runs/promotion-governance/app-spec.json`. Do not edit the tables by hand; change `tooling/kf/rebase-t21-ir.mjs`, re-run `--write` and `--doc`.", "");
  L.push("**Status:** authored and validated offline (engine + workflow-ext), dry-run against live with read-only GETs. **Not published.** T2.5 retires the legacy items first (design §10.3), then publishes this graph once; later graph changes are additive only.", "");
  L.push("## Flows", "");
  L.push("| IR name (key) | Display name in Kissflow | Flow id | Type |", "|---|---|---|---|");
  L.push(`| ${FLOW} | ${DISPLAY[FLOW]} | \`${FLOW_ID}\` | Process |`, `| ${LINE} | ${DISPLAY[LINE]} | \`${LINE_ID}\` | Dataform |`, "");
  L.push("- The IR name stays the key (references, grants, the seed map and the app's `kf:blueprint` find the flows by it). Only the Kissflow display name changes, on the model and the flow shell, at publish.");
  L.push("- `npm run kf:blueprint` in the app picks up the new fields and the new step names at once. The legacy writer still walks the old steps (Build, Funds Approval, …), so regenerate only together with the T2.3 writer.", "");
  L.push("## Global rules in every condition", "");
  L.push(`- **Cancel switch (rule 1):** every step except the three cancellation steps carries \`${LIVE}\`. The writer never writes \`No\`: it writes \`Activity_Cancelled\` only as \`Yes\` (Phase 4), so every live item relies on \`NOT(<blank> = "Yes")\` being true. **That is not probed live: it is the first T2.5 smoke test after publish, on a fresh \`[TEST]\` item.** If it fails (every step skipped), add \`Activity_Cancelled\` as an Editable field override at ACT.REQ and ACT.UPLOAD and have the writer send \`No\` at create and on the Start update.`);
  L.push(`- **Deduction jump (rule 2):** ACT.ACCEPT, ACT.READY, ACT.HOLD, ACT.EXEC and ACT.EXEC_LATE also carry \`${NOT_DED}\`, so a deduction-linked activity jumps to finance review. The writer sets \`Claim_Source = "Execution"\` at create (\`"Deduction"\` for a retroactive item).`);
  L.push("- **Field assignees (P3):** every step assigned only through fields carries `NOT(ISBLANK(<field>))`; a blank field would refuse the submit (400 050501), never skip.");
  L.push("- **Shapes:** `AND`/`OR` always binary (nested), `=` on Select fields (Yes/No flags rather than numeric comparisons), `HAS()` on the Finance_Decision multi-select. The apply path re-homes NOT/ISBLANK/HAS categories (workflow-ext `fixFunctionCategories`, wired into `apply-ir.mjs` draft PUTs), otherwise every submit into such a step fails with 01088.", "");
  L.push("## Steps (graph order) ↔ stage codes", "");
  L.push("Native step names are neutral and frozen and equal `nativeStepName` in the app's PG Stage Map (`app/src/seed/stageMap.ts`). Services map the current step to its stage code by name (the step id is server-side). ACT.ROUTE is not a step: routing runs in the acting session at Request, Bulk upload, Approval level 1 (scope edit) and Returned by principal.", "");
  L.push("**Buttons:** Reject is Hidden on every step except ACT.CANCELLED (P7: a Hidden Reject is enforced over REST). Withdraw is shown up to ACT.PRINCIPAL_RET (initiator pull-back before approval) and Hidden from ACT.APPROVED on (a post-approval cancel goes through the change request). Reassign keeps the platform default (shown) for Admin break-glass (P5 F1). Send back: the listed targets are the only ones offered (the platform offers only steps the item has passed, P6); \"hidden\" removes the button.", "");
  L.push("| # | Stage code | Native step | Assignees | Runs when (condition) | Send back to | Buttons | SLA (minutes) |", "|---|---|---|---|---|---|---|---|");
  steps.forEach((s, i) => L.push(`| ${i + 1} | \`${s.stage_code}\` | ${esc(s.name)}${s.branch ? ` *(parallel: ${esc(s.branch)})*` : ""} | ${esc(i === 0 ? "initiator (Trade Marketing and the other initiating roles)" : i === steps.length - 1 ? "—" : who(s))} | ${s.condition ? `\`${esc(s.condition)}\`` : i === 0 || i === steps.length - 1 ? "—" : "always"} | ${esc(sb(s))} | ${esc(i === 0 || i === steps.length - 1 ? "—" : btn(s))} | ${s.sla_minutes ? `\`${esc(s.sla_minutes)}\`` : "—"} |`));
  L.push("", "### Loops (GotoTask)", "", "| Goto | After | Back to | Condition | Why it cannot spin |", "|---|---|---|---|---|");
  for (const g of flow.workflow.gotos) L.push(`| ${esc(g.name)} | ${esc(g.after)} | ${esc(g.target)} | \`${esc(g.condition)}\` | ${esc(g.stage_note)} |`);
  L.push("", "### Step notes and decisions", "", "| Stage code | Decisions (UI) | Note |", "|---|---|---|");
  for (const s of steps) L.push(`| \`${s.stage_code}\` | ${esc((s.decision || []).join(" / ") || "—")} | ${esc(s.note || "")} |`);
  L.push("", "## Per-step permissions", "");
  L.push(`Sections not listed are **ReadOnly**. Field overrides win over their section. "Remarks only" at L2–L4, the twins and R1–R4 means no header, line or routing data; each approval step may still write its own bookkeeping (its level's stamp, its SLA flag, \`Send_Back_Count\`, \`Remarks\`). Control sections (Approvers, Checkpoints, Approval Record, Stage Control, Cancellation) are never editable at an approval step. Approvers and Checkpoints are editable only where routing runs (P2 F1: re-verified at every approval through Routing_JSON and its hash; tamper-evident only together with the re-resolution, check-v2 #39). Lines (PG Activity Line) are a dataform: the L1 co-author writes them through the Approver grant; services restrict which lines.`, "");
  L.push("| Stage code | Permissions |", "|---|---|");
  for (const s of steps.slice(0, -1)) L.push(`| \`${s.stage_code}\` | ${esc(permSummary(s))} |`);
  L.push("", "## PG Trade Activity fields", "");
  L.push("Every field below is **optional in Kissflow**. Where the design says required, the UI gate enforces it (D22: a step-Mandatory field is refused on the REST update route). Existing fields keep id, type and section; the only live-field edit is `Support_Envelope` becoming optional (optional fund module, design §2.2).", "");
  const newIds = new Set(HEADER_FIELDS.map((f) => f.id));
  const bySec = new Map();
  for (const f of flow.fields) { const k = f.section || "Details"; if (!bySec.has(k)) bySec.set(k, []); bySec.get(k).push(f); }
  L.push("| Section | Field id | Type | List / reference | New in T2.1 |", "|---|---|---|---|---|");
  for (const [sec, fs] of bySec) for (const f of fs) L.push(`| ${esc(sec)} | \`${f.id}\` | ${f.type} | ${esc(f.referredList || f.ref || "")} | ${newIds.has(f.id) ? "yes" : ""} |`);
  L.push("", "**Design name → field id where they differ:** Customer_Account = `Retail_Partner` (reference to PG Retail Partner = PG Customer Account); Target_KPI = `Success_Metric`; Currency = `Currency_Code`; Display reference = built in the UI (entity–unit–sequence, \"R-\" for retroactive), not stored.", "");
  L.push("**Assignee fields:** `Initiator` (User; set by bulk import, else blank: the creator is always an assignee), `Level_1..4_Approver`, `Level_1..4_Escalation`, `Dispute_Approver`, `Dispute_Extra_Approver`, `Cancel_Approver` (MultiUser), `Cancel_Final_Actor` (User). Values are Kissflow users taken from `PG Person.Kissflow_User_Id`. Segregation of duties compares PG Person identity, not Kissflow users (check-v2 #33).", "");
  L.push("**Flags written by services (Select PG Yes No):** `Funds_Review_Required`, `Principal_Approval_Required`, `Principal_Acceptance_Required`, `Readiness_Required`, `Review_Required` (routing/approval), `SLA_Breached_L1..L4`, `Proof_Overdue` (Deadline Shepherd), `Revise_Requested` (Change Request revise), `Reapproval_R3_Required`, `Reapproval_R4_Required` (finance return), `Activity_Cancelled`, `Agreement_Issued`, `Requires_Extra_Approval`. `Approval_SLA_Days` and `Dispute_SLA_Days` drive the native SLAs (deadline marker only, P4: `_current_context[].ExpectedAt`).", "");
  L.push("## PG Activity Line fields", "");
  const lineNew = new Set(LINE_FIELDS.map((f) => f.id));
  L.push("| Section | Field id | Type | List / reference | New in T2.1 |", "|---|---|---|---|---|");
  for (const f of line.fields) L.push(`| ${esc(f.section || "Details")} | \`${f.id}\` | ${f.type} | ${esc(f.referredList || f.ref || "")} | ${lineNew.has(f.id) ? "yes" : f.id === "Plan_Change" ? "relabelled \"Change Request\" (same id)" : ""} |`);
  L.push("", "Tax_Class holds the class code (as on PG Brand / PG SKU); the rate comes from PG Tax Class for the entity's country. A lump-sum line's expected claim is its contribution; quantity engines answer \"not applicable to lump-sum lines\".", "");
  L.push("## Lists", "");
  L.push("| List | Items | Change |", "|---|---|---|");
  for (const [n, items] of NEW_LISTS) L.push(`| ${n} | ${esc(items.join(", "))} | new |`);
  for (const [n, add] of Object.entries(LIST_APPENDS)) L.push(`| ${n} | ${esc(ir.lists.find((l) => l.name === n).items.join(", "))} | += ${esc(add.join(", "))} (append-only) |`);
  L.push("", "## Grants", "");
  for (const g of GRANT_CHANGES) L.push(`- ${g.role} → ${g.model}: ReadOnly → **${g.level}**. Why: ${g.why}.`);
  L.push("", "## Before publishing (T2.5)", "");
  L.push("- **Plan and dry run:** `node tooling/kf/apply-rebase-t21.mjs` (offline gates, then read-only GETs; report in `runs/promotion-governance/apply-rebase-t21-report.json`). It has no write path.");
  L.push("- **Retire first** (design §10.3, check-v2 #29–#31): running items follow the latest published graph, and the legacy steps `Execution` and `Review` keep their activity ids in the new graph, so a legacy item left open would continue inside it. Reject every open legacy item with \"[RETIRED] rebase phase 2\" (services exclude by the reject note and Stage_Code, never by title); drafts cannot be rejected and are re-titled in the creator's session; open child items (claims, evidence, disputes, plan changes) are listed in the retire report.");
  L.push("- **Publish shape:** the process draft is REPLACED, not merged: the plan removes every legacy workflow entity (activities, step permissions, resources, conditions), keeps every live field and server metadata, adds the new fields and the whole graph in one draft PUT (`apply-ir.mjs` `ext` option, or the runner's `planReplace` result) and renames the model and the shell to the display name. The line dataform change is append-only plus the relabel and the display name. Lists are created / appended before the flows. Two grant levels change (Grants above).");
  L.push("- **Smoke test on a fresh `[TEST]` item right after the publish**, before the seed: Request → L1 (field assignee) → L1 overdue twin via the flag → L2 skipped when blank → principal approval and return loop → Approved; a cancel at Execution reaching Cancelled with Reject shown; a Finance review rework loop; send-back targets offered at L3. Reject the test item afterwards.");
  L.push("- **Seeding (T2.2/T2.5):** the seed map still walks the legacy step names, so `tooling/kf/seed/build-payloads.mjs` reports the PG Promotion walks as invalid until seed slice S2 maps the new graph. The new references (Deduction → PG Claim, Posting_Set → PG Settlement, Cancel_Request → PG Plan Change) close reference cycles with flows that point back at the activity: create the activity first and link afterwards.");
  L.push("", "## Platform facts this contract relies on (research/14)", "");
  L.push("- P2: approver and routing fields are Editable where routing runs; the create route leaks ReadOnly values, the update route enforces (400 050313).");
  L.push("- P3: Field, MultiUser, `_created_by` and Field + AppRole assignees work; a blank field refuses the submit unless the step's condition skips it.");
  L.push("- P4: the overdue twin is entered by an assignee submit with `SLA_Breached_Ln = Yes`; native breach only sets `ExpectedAt`.");
  L.push("- P6: multi-select parallel arms and GotoTask loops work; send-back lists only passed steps.");
  L.push("- P7: a Hidden Reject is enforced over REST (400 050312); a shown Reject ends the item Rejected with the note kept.");
  L.push("- P10: writes outside a step's permission are refused atomically, naming every field.");
  L.push("- **Not yet probed live (smoke-test in T2.5 on a fresh `[TEST]` item before seeding):** send-back targets (the stored shape is copied from exported reference metadata), `NOT(<Select> = \"Yes\")` with a blank value, a step whose Field assignees are partly blank, AND nested three deep, a draft this size (~190 header fields × 39 steps of per-column permissions). Fallbacks: drop the targets (native send-back offers every passed step; services restrict), writer defaults for the flags.", "");
  return L.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ir = JSON.parse(readFileSync(SPEC, "utf8"));
  const changes = patchSpec(ir);
  console.log(`${changes.length} change(s)`);
  for (const c of changes.slice(0, 60)) console.log("  " + c);
  if (changes.length > 60) console.log(`  … ${changes.length - 60} more`);
  if (process.argv.includes("--write") && changes.length) { writeFileSync(SPEC, asciiJson(ir) + "\n"); console.log(`written ${SPEC.replace(ROOT + "/", "")}`); }
  if (process.argv.includes("--doc")) {
    const cur = JSON.parse(readFileSync(SPEC, "utf8"));
    if (patchSpec(structuredClone(cur)).length) { console.error("app-spec.json is not patched yet: run --write first"); process.exit(1); }
    writeFileSync(DOC, renderDoc(cur) + "\n");
    console.log(`written ${DOC.replace(ROOT + "/", "")}`);
  }
}
