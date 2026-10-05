#!/usr/bin/env node
// Rebase T1.1 (plan 2026-10-05, design v2 §2.1 rows 12, 20–31, 36–37 and §3): the configuration layer in the
// backend IR. This file is the single source for what T1.1 adds to runs/promotion-governance/app-spec.json:
//   • 13 configuration dataforms (PG Legal Entity … PG Dispute Route)
//   • field additions on 7 existing dataforms (Principal, Retail Partner = Customer Account, Brand, SKU,
//     Authority Matrix = Approval Rule, Policy, Person); every addition is optional and appended
//   • P8 type changes: the old field keeps its id and type and is marked `native_hidden` (its form column gets
//     IsHidden at apply time); its replacement is a NEW field id. Nothing is deleted, no live field changes.
//   • 41 new lists, 4 lists extended append-only (Counterparty, Pack Cadence, Claim Calc Rule, Record Type)
//   • grants for the new flows only: internal roles read the configuration, external roles read the three
//     flows their screens label with (Activity Type, Stage Map, Dispute Route), every role writes its own
//     Notification Log rows (like PG Activity Log). The built-in Admin role writes everything natively.
// Field ids follow the app's config types (app/src/domain/types/config.ts) so services map 1:1 (CONFIG-FLOWS.md).
// Generic defaults only: no customer names, currency, ERP codes or acronyms.
//
// usage  node tooling/kf/rebase-t11-ir.mjs            check: print what --write would change (no file written)
//        node tooling/kf/rebase-t11-ir.mjs --write    patch app-spec.json in place (idempotent)
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SPEC = join(ROOT, "runs/promotion-governance/app-spec.json");

// ── lists ──────────────────────────────────────────────────────────────────────────────────────────────────
export const NEW_LISTS = [
  ["PG Config Status", ["Active", "Retired"]],
  ["PG Unit Type", ["Region", "Branch", "Channel"]],
  ["PG Customer Group", ["Modern Trade / Key Account", "Traditional Trade", "Food Service", "E-Commerce"]],
  ["PG Outlet Class", ["Hypermarket", "Supermarket", "Convenience", "Wholesale"]],
  ["PG Account Level", ["Chain", "Account"]],
  ["PG Engagement Mode", ["Portal", "Offline"]],
  ["PG Principal Checkpoint", ["Pre-plan", "Post-approval", "Both"]],
  ["PG Activity Class", ["Promotion", "Returns"]],
  ["PG Posting Class", ["Discount", "Service"]],
  ["PG Proof Rule", ["Document", "Photo", "Sell-out", "Invoice"]],
  ["PG Optional Step", ["Customer acceptance", "Readiness", "Review"]],
  ["PG Approval Preset", ["Reference", "Governed", "Lean", "Custom"]],
  ["PG Rule Process", ["Activity", "Agreement", "Re-approval", "Retro"]],
  ["PG Level Mode", ["Required", "If found", "Off"]],
  ["PG Funds Mode", ["Required", "Off"]],
  ["PG Principal Mode", ["If co-funding and workspace", "If workspace", "Always", "Off"]],
  ["PG Workspace Condition", ["Any", "Yes", "No"]],
  ["PG Position", ["Key Account Lead", "Sales Manager", "Sales Unit Head", "Commercial Director", "Finance Reviewer", "Posting Approver", "Finance Controller"]],
  ["PG Directory Scope", ["All", "Activity", "Agreement", "Deduction"]],
  ["PG Directory Role Type", ["Primary", "Escalation"]],
  ["PG Directory Source", ["Manual", "Import", "Reference migration"]],
  ["PG Delegation Kind", ["Temporary cover", "Handover"]],
  ["PG Delegation Status", ["Planned", "Active", "Ended", "Cancelled"]],
  ["PG Stage Process", ["Activity", "Agreement", "Rebate settlement", "Change request", "Deduction"]],
  ["PG Spine Stage", ["Request", "Role assignment", "Approval", "Principal", "Approved", "Execution", "Finance review", "Posting", "Principal acceptance", "Review", "Completed", "Cancelled"]],
  ["PG Cancel Phase", ["Pre-approval", "Post-approval"]],
  ["PG Open Closed", ["Open", "Closed", "Cancelled"]],
  ["PG Tax Kind", ["Standard", "Zero-rated", "Exempt", "Out of scope"]],
  ["PG GL Component", ["Distributor share", "Margin adjustment", "Fund draw"]],
  ["PG Posting Rule Kind", ["Recovery", "Principal tax", "Customer document"]],
  ["PG Principal Origin", ["Local", "Foreign"]],
  ["PG Fund Check", ["NA", "Yes", "No"]],
  ["PG Recovery Method", ["Debit note", "Fund draw"]],
  ["PG Notification Event", ["Submitted", "Level pending", "Sent back", "Escalated", "Principal approval needed", "Activity approved", "Cancel requested", "Cancellation approved", "Cancelled during campaign", "Proof due", "Finance returned", "Posted", "Principal comment", "Principal dispute", "Deduction to claim", "Rebate due", "Agreement activated", "Draft retired", "Bulk import completed", "Delegation changed", "Routing blocked", "Routing tampered"]],
  ["PG Notification Channel", ["In-app", "Email"]],
  ["PG Notification Status", ["Queued", "Sent", "Read"]],
  ["PG Dispute Category", ["Finance-related", "Non-finance", "Other"]],
  ["PG Dispute Route Target", ["Finance", "Initiator", "Level 3"]],
  ["PG Person Status", ["Active", "Inactive", "Left"]],
  ["PG Contact Role", ["Trade", "Marketing", "Finance", "Claims"]],
  ["PG Policy Group", ["Routing", "Timers", "Cancellation", "Finance", "Agreements", "Notifications", "Imports"]],
];
/** Append-only extensions of live lists (POST …/items replaces, so the live items stay a prefix). */
export const LIST_APPENDS = {
  "PG Counterparty": ["Both"],
  "PG Pack Cadence": ["Both"],
  "PG Claim Calc Rule": ["Lump Sum", "Slab on Sales", "Periodic Fixed"],
  // Activity Log rows for configuration writes (T1.3) need these: an off-list Select value is silently cleared (P9)
  "PG Record Type": ["Legal Entity", "Sales Unit", "Activity Type", "Approval Rule", "Approver Directory", "Delegation", "Notification Rule", "Stage Map", "Tax Class", "GL Account", "Posting Rule", "Principal Margin", "Dispute Route", "Customer Account", "Principal", "Person", "Brand", "SKU"],
};

// ── field helpers ──────────────────────────────────────────────────────────────────────────────────────────
const name = (id) => id.replace(/_/g, " ");
const T = (id, x = {}) => ({ id, name: name(id), type: "Text", ...x });
const TA = (id, x = {}) => ({ id, name: name(id), type: "Textarea", ...x });
const N = (id, x = {}) => ({ id, name: name(id), type: "Number", ...x });
const B = (id, x = {}) => ({ id, name: name(id), type: "Boolean", ...x });
const D = (id, x = {}) => ({ id, name: name(id), type: "Date", ...x });
const DT = (id, x = {}) => ({ id, name: name(id), type: "DateTime", ...x });
const S = (id, list, x = {}) => ({ id, name: name(id), type: "Select", referredList: list, ...x });
const MS = (id, list, x = {}) => ({ id, name: name(id), type: "Multiselect", referredList: list, ...x });
const LOOKUP = {
  "PG Person": { name: "Person Name", id: "Person_Name", type: "Text" },
  "PG Principal": { name: "Principal Name", id: "Principal_Name", type: "Text" },
  "PG Retail Partner": { name: "Retail Partner Name", id: "Retail_Partner_Name", type: "Text" },
  "PG Legal Entity": { name: "Entity Name", id: "Entity_Name", type: "Text" },
  "PG Sales Unit": { name: "Unit Name", id: "Unit_Name", type: "Text" },
  "PG Activity Type": { name: "Type Name", id: "Type_Name", type: "Text" },
  "PG Notification Rule": { name: "Rule Code", id: "Rule_Code", type: "Text" },
};
const R = (id, ref, x = {}) => ({ id, name: name(id), type: "Reference", ref, lookup: [LOOKUP[ref]], ...x });
const STATUS = S("Config_Status", "PG Config Status"); // "Status" is avoided as a field id

// ── the 13 configuration dataforms ─────────────────────────────────────────────────────────────────────────
export const NEW_FORMS = [
  { name: "PG Legal Entity", row: 20, app: "legalEntities",
    description: "Configuration: a company code with its country, currency and the default tax class for its lines. One by default, several allowed.",
    fields: [T("Entity_Name", { required: true }), T("Entity_Code", { required: true }), T("Country", { required: true }), T("Currency_Code"), T("Default_Tax_Class"), STATUS] },
  { name: "PG Sales Unit", row: 21, app: "salesUnits",
    description: "Configuration: an organisation unit (region, branch or channel). Approver directory rows and customer accounts are scoped by it.",
    fields: [T("Unit_Name", { required: true }), T("Unit_Code", { required: true }), S("Unit_Type", "PG Unit Type"), R("Legal_Entity", "PG Legal Entity"), STATUS] },
  { name: "PG Activity Type", row: 22, app: "activityTypes",
    description: "Configuration: activity class and type, with its posting class, proof rule and optional steps.",
    fields: [T("Type_Name", { required: true }), T("Type_Code", { required: true }), S("Activity_Class", "PG Activity Class"), S("Posting_Class", "PG Posting Class"), S("Proof_Rule", "PG Proof Rule"), MS("Optional_Steps", "PG Optional Step"), STATUS, TA("Type_Notes")] },
  { name: "PG Approver Directory", row: 23, app: "approverDirectory",
    description: "Configuration: who fills each position, by scope. One person per row; a blank scope column means All; lower priority wins; same scope and priority = joint approvers.",
    fields: [T("Directory_Key", { required: true }), S("Process_Scope", "PG Directory Scope"), S("Position", "PG Position", { required: true }), S("Role_Type", "PG Directory Role Type"), R("Person", "PG Person", { required: true }),
      R("Legal_Entity", "PG Legal Entity"), R("Sales_Unit", "PG Sales Unit"), R("Principal", "PG Principal"), S("Customer_Group", "PG Customer Group"), S("Outlet_Class", "PG Outlet Class"), T("Customer_Chain"), R("Customer_Account", "PG Retail Partner"),
      N("Priority_Rank"), D("Effective_From"), D("Effective_To"), STATUS, S("Source", "PG Directory Source"), TA("Notes")] },
  { name: "PG Delegation", row: 24, app: "delegations",
    description: "Configuration: temporary cover or handover from one person to another, with an optional position and sales-unit filter and the log of tasks moved.",
    fields: [T("Delegation_Title", { required: true }), R("From_Person", "PG Person", { required: true }), R("To_Person", "PG Person", { required: true }), S("Kind", "PG Delegation Kind"), S("Position_Filter", "PG Position"), R("Sales_Unit_Filter", "PG Sales Unit"),
      D("Start_Date"), D("End_Date"), B("Reassign_Open_Tasks"), S("Delegation_Status", "PG Delegation Status"), D("Applied_On"), D("Reverted_On"), TA("Log_JSON")] },
  { name: "PG Notification Rule", row: 25, app: "notificationRules",
    description: "Configuration: event, recipients and template (English and Arabic). No recipient is hard-coded anywhere else.",
    fields: [T("Rule_Code", { required: true }), S("Event", "PG Notification Event"), TA("Recipients_JSON"), T("Recipients_Summary"), S("Channel", "PG Notification Channel"), T("Subject_EN"), TA("Body_EN"), T("Subject_AR"), TA("Body_AR"), N("Days_Offset"), B("Is_Active")] },
  { name: "PG Notification Log", row: 26, app: "notificationLog",
    description: "Outbox: every in-app notice and simulated email, with the rule, recipient and record it concerns.",
    fields: [T("Log_Subject", { required: true }), R("Notification_Rule", "PG Notification Rule"), S("Event", "PG Notification Event"), R("Recipient_Person", "PG Person"), T("Recipient_Label"), S("Channel", "PG Notification Channel"), TA("Body"), T("Record_Flow"), T("Record_Id"), DT("Sent_At"), S("Delivery_Status", "PG Notification Status")] },
  { name: "PG Stage Map", row: 27, app: "stageMap",
    description: "Configuration: stage code to business label, spine stage, approval level, position and placeholder ERP statuses. Keyed on codes, never on step names.",
    fields: [T("Stage_Code", { required: true }), S("Stage_Process", "PG Stage Process"), T("Native_Step_Id"), T("Native_Step_Name"), T("Stage_Label"), S("Spine_Stage", "PG Spine Stage"), N("Approval_Level"), S("Position", "PG Position"), T("Overdue_Twin_Of"),
      T("ERP_Status"), T("ERP_SendBack_Status"), T("ERP_Cancel_Status"), S("Cancel_Phase", "PG Cancel Phase"), S("Open_Closed", "PG Open Closed"), N("Sort_Order"), STATUS] },
  { name: "PG Tax Class", row: 28, app: "taxClasses",
    description: "Configuration: tax class by country to rate, for per-line tax. Tax codes are neutral placeholders a customer maps to its own.",
    fields: [T("Tax_Class_Name", { required: true }), T("Class_Code", { required: true }), T("Country", { required: true }), S("Tax_Kind", "PG Tax Kind"), N("Rate_Pct"), T("Tax_Code"), STATUS] },
  { name: "PG GL Account", row: 29, app: "glAccounts",
    description: "Configuration: the GL account per posting component (distributor share, margin adjustment, fund draw). Codes are neutral placeholders.",
    fields: [T("GL_Name", { required: true }), S("Component", "PG GL Component"), T("Account_No"), T("Document_Type"), T("Posting_Key"), T("Tax_Code"), STATUS] },
  { name: "PG Posting Rule", row: 30, app: "postingRules",
    description: "Configuration: recovery, principal-tax and customer-document rules in one table. Key columns a kind does not use stay blank.",
    fields: [T("Rule_Label", { required: true }), S("Rule_Kind", "PG Posting Rule Kind", { required: true }), S("Principal_Origin", "PG Principal Origin"), S("Posting_Class", "PG Posting Class"), S("Fund_Check", "PG Fund Check"), T("Entity_Country"), T("Customer_Country"),
      S("Recovery_Method", "PG Recovery Method"), T("Document_Type"), T("Posting_Key"), B("Debit_Note_Required"), T("Tax_Code"), B("Tax_Calculated"), STATUS, TA("Rule_Notes")] },
  { name: "PG Principal Margin", row: 31, app: "principalMargins",
    description: "Configuration: margin % by principal and activity class or type. No row means 0%; a type row beats a class row.",
    fields: [T("Margin_Label", { required: true }), R("Principal", "PG Principal", { required: true }), S("Activity_Class", "PG Activity Class"), R("Activity_Type", "PG Activity Type"), N("Margin_Pct"), STATUS] },
  { name: "PG Dispute Route", row: 12, app: "disputeRoutes",
    description: "Configuration: dispute reason to category, counterparty, route target and an optional extra (level 4) approval, with its SLA.",
    fields: [T("Route_Name", { required: true }), S("Reason", "PG Dispute Reason", { required: true }), S("Dispute_Category", "PG Dispute Category"), S("Counterparty", "PG Counterparty"), S("Route_To", "PG Dispute Route Target"), B("Requires_Extra_Approval"), N("SLA_Days"), B("Is_Active")] },
];

// ── additions on existing dataforms (appended, optional) and P8 hides ──────────────────────────────────────
export const FIELD_ADDS = {
  "PG Principal": [T("Origin_Country"), B("Workspace_Access"), T("Supplier_Account"), T("Fund_Account"), B("Tax_Applicable"), S("Checkpoint", "PG Principal Checkpoint")],
  "PG Retail Partner": [R("Legal_Entity", "PG Legal Entity"), R("Sales_Unit", "PG Sales Unit"), S("Customer_Group", "PG Customer Group"), S("Outlet_Class", "PG Outlet Class"), S("Account_Level", "PG Account Level"),
    R("Parent_Chain", "PG Retail Partner"), T("Chain_Code"), T("Settlement_Account"), T("Origin_Country"), S("Engagement_Mode", "PG Engagement Mode")],
  "PG Brand": [B("Is_Delisted"), T("Tax_Class")],
  "PG SKU": [B("Is_Delisted"), T("Tax_Class"), T("Tax_Class_By_Country")],
  "PG Authority Matrix": [S("Preset", "PG Approval Preset"), S("Rule_Process", "PG Rule Process"), N("Cofunding_Min"), N("Cofunding_Max"), S("Principal_Workspace", "PG Workspace Condition"), N("Utilisation_Min"),
    R("Activity_Type", "PG Activity Type"), S("Customer_Group", "PG Customer Group"), S("L1_Mode", "PG Level Mode"), S("L2_Mode", "PG Level Mode"), S("L3_Mode", "PG Level Mode"), S("L4_Mode", "PG Level Mode"),
    S("Funds_Mode", "PG Funds Mode"), S("Principal_Mode", "PG Principal Mode"), D("Effective_From"), D("Effective_To")],
  "PG Policy": [TA("Value_JSON"), S("Policy_Group", "PG Policy Group"), B("Is_Assumption"), B("Is_Locked")],
  "PG Person": [S("Person_Status", "PG Person Status"), S("Contact_Role", "PG Contact Role")],
};
/** P8 (research/14): old field id and type kept, column hidden in the native form, replacement named. */
export const HIDES = {
  "PG Retail Partner": { Retail_Group: ["Customer_Group"] },
  "PG Authority Matrix": { Mechanic: ["Activity_Type"], Required_Authority_Level: ["L1_Mode", "L2_Mode", "L3_Mode", "L4_Mode"], Required_Authority_Level_Code: ["L1_Mode", "L2_Mode", "L3_Mode", "L4_Mode"] },
  "PG Person": { Authority_Level: [] },
};

// ── grants (new flows only) ────────────────────────────────────────────────────────────────────────────────
const INTERNAL = ["Trade Marketing", "Commercial Finance", "Approver", "Field Merchandiser", "Claims Analyst", "Executive"];
const EXTERNAL = ["Principal", "Retail Partner"];
const EXTERNAL_READ = new Set(["PG Activity Type", "PG Stage Map", "PG Dispute Route"]);
export function newPermissions() {
  const out = [];
  for (const f of NEW_FORMS) {
    if (f.name === "PG Notification Log") {
      for (const role of [...INTERNAL.filter((r) => r !== "Executive"), ...EXTERNAL]) out.push({ role, model: f.name, level: "Editable", scope: "my", intent: "T1.1: each session writes the notices it raises (like PG Activity Log)" });
      out.push({ role: "Executive", model: f.name, level: "ReadOnly", scope: "all" });
      continue;
    }
    for (const role of INTERNAL) out.push({ role, model: f.name, level: "ReadOnly", scope: "all", intent: "T1.1: configuration is read by internal sessions; the built-in Admin writes" });
    if (EXTERNAL_READ.has(f.name)) for (const role of EXTERNAL) out.push({ role, model: f.name, level: "ReadOnly", scope: "all", intent: "T1.1: labels and routes shown on external screens" });
  }
  return out;
}

// ── patch ──────────────────────────────────────────────────────────────────────────────────────────────────
const asciiJson = (j) => JSON.stringify(j, null, 2).replace(/[\u0080-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
export function patchSpec(ir) {
  const changes = [];
  for (const [n, items] of NEW_LISTS) if (!ir.lists.some((l) => l.name === n)) { ir.lists.push({ name: n, items }); changes.push(`list + ${n} (${items.length})`); }
  for (const [n, add] of Object.entries(LIST_APPENDS)) {
    const l = ir.lists.find((x) => x.name === n);
    if (!l) throw new Error(`list ${n} missing`);
    const miss = add.filter((x) => !l.items.includes(x));
    if (miss.length) { l.items.push(...miss); changes.push(`list ${n} += ${miss.join(", ")}`); }
  }
  for (const nf of NEW_FORMS) {
    if (ir.forms.some((f) => f.name === nf.name)) continue;
    ir.forms.push({ name: nf.name, flowType: "Form", description: nf.description, from_entity: [], rationale: `Rebase T1.1 configuration dataform (design v2 §2.1 row ${nf.row}); app collection ${nf.app}. Admin writes natively; internal roles read.`, fields: nf.fields });
    changes.push(`form + ${nf.name} (${nf.fields.length} fields)`);
  }
  for (const [fn, adds] of Object.entries(FIELD_ADDS)) {
    const f = ir.forms.find((x) => x.name === fn);
    if (!f) throw new Error(`form ${fn} missing`);
    for (const a of adds) if (!f.fields.some((x) => x.id === a.id)) { f.fields.push(a); changes.push(`${fn} + ${a.id}:${a.type}`); }
  }
  for (const [fn, hides] of Object.entries(HIDES)) {
    const f = ir.forms.find((x) => x.name === fn);
    for (const [id, by] of Object.entries(hides)) {
      const fld = f.fields.find((x) => x.id === id);
      if (!fld) throw new Error(`${fn}.${id} missing`);
      if (!fld.native_hidden) { fld.native_hidden = true; fld.superseded_by = by; changes.push(`${fn}.${id} native_hidden`); }
    }
  }
  const have = new Set(ir.permissions.map((p) => `${p.role}::${p.model}`));
  for (const p of newPermissions()) if (!have.has(`${p.role}::${p.model}`)) { ir.permissions.push(p); changes.push(`grant ${p.role} -> ${p.model} ${p.level}`); }
  // architecture + security notes for the new flows (documentation blocks; not read by the builder)
  for (const nf of NEW_FORMS) {
    const id = `${nf.name.replace(/[^A-Za-z0-9]+/g, "_")}_A00`;
    if (!ir.architecture.flows.some((x) => x.name === nf.name)) ir.architecture.flows.push({ id, name: nf.name, type: "Form", tier: "config", from_entity: [], journeys: [], rules: [], child_tables: [], rationale: `Rebase T1.1 (design v2 §2.1 row ${nf.row}, §3).` });
    if (!ir.security.matrix[nf.name]) {
      const row = { flowType: "Form" };
      for (const p of newPermissions().filter((x) => x.model === nf.name)) row[p.role] = p.level;
      ir.security.matrix[nf.name] = row;
    }
  }
  ir.architecture.rebase_t11 = {
    date: "2026-10-05",
    summary: "13 configuration dataforms, field additions on 7 dataforms, 41 new lists, 4 lists extended. P8 type changes: new field ids; the old field keeps id and type and its native column is hidden (native_hidden). No process graph changes.",
    contract: "runs/promotion-governance/CONFIG-FLOWS.md",
    apply: "tooling/kf/apply-rebase-t11.mjs",
  };
  return changes;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ir = JSON.parse(readFileSync(SPEC, "utf8"));
  const changes = patchSpec(ir);
  console.log(`${changes.length} change(s)`);
  for (const c of changes.slice(0, 400)) console.log("  " + c);
  if (process.argv.includes("--write") && changes.length) { writeFileSync(SPEC, asciiJson(ir) + "\n"); console.log(`written ${SPEC.replace(ROOT + "/", "")}`); }
}
