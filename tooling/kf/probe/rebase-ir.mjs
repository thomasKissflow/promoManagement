// Rebase P0.2 platform probes: the App-Spec IR for NEW disposable "ZZ Rebase …" flows (design-v2 §7).
// The PG flows are never touched. The engine builds plain AppRole workflows; tooling/kf/workflow-ext.mjs then adds
// what the engine cannot author (Field assignees, goto, step SLA, per-step Reject) — see EXT below.
//   ZZ Rebase Perms           P2 (ReadOnly / Hidden at Start), P10 (per-step edit rights), P7 (Reject per step, withdraw)
//   ZZ Rebase Field Assignee  P3 (User / MultiUser field assignee, Field + AppRole, blank field, initiator field)
//   ZZ Rebase Overdue Twin    P4 (SLA from a value, conditional twin entered on SLA_Breached_L1 = "Yes")
//   ZZ Rebase Loops           P6 (multi-select parallel branches, goto back to an earlier step, native send-back)
//   ZZ Rebase Account         P9 (dataform self-reference, Multiselect writes)
// Roles: "ZZ Probe Role" (exists since Phase 3; the API user is its only member) initiates and acts;
// "ZZ Rebase Empty Role" has NO members, so a task that reaches a person through it can only have come via a field.
export const ROLE = "ZZ Probe Role";
export const EMPTY = "ZZ Rebase Empty Role";
export const R = {
  perms: "ZZ Rebase Perms",
  route: "ZZ Rebase Field Assignee",
  twin: "ZZ Rebase Overdue Twin",
  loops: "ZZ Rebase Loops",
  account: "ZZ Rebase Account",
};
export const LISTS = {
  yesNo: { name: "ZZ Rebase Yes No", items: ["Yes", "No"] },
  decision: { name: "ZZ Rebase Decision", items: ["Send to posting", "Insufficient proof", "Master data correction", "Claim change"] },
  units: { name: "ZZ Rebase Units", items: ["North", "South", "East", "West"] },
};
const f = (name, type, extra = {}) => ({ name, type, ...extra });

export function rebaseIR() {
  const forms = [
    {
      name: R.perms,
      flowType: "Process",
      description: "Disposable rebase probe (P2, P7, P10): per-step field rights, Reject per step, withdraw.",
      fields: [
        f("Title", "Text", { required: true, section: "Header" }),
        f("Amount", "Number", { section: "Header" }),
        f("Header Note", "Text", { section: "Header" }),
        f("Level 1 Approver", "MultiUser", { section: "Approvers", ref: "User" }),
        f("Routing JSON", "Textarea", { section: "Approvers" }),
        f("Routing Hash", "Text", { section: "Approvers" }),
        f("Stage Code", "Text", { section: "Control" }),
        f("Control Flag", "Text", { section: "Control" }),
        f("Remarks", "Textarea", { section: "Review" }),
      ],
      workflow: {
        steps: [
          { name: "Request", actor: ROLE, field_permissions: { "Level 1 Approver": "ReadOnly", "Routing JSON": "ReadOnly", "Routing Hash": "Hidden", "Stage Code": "ReadOnly", "Control Flag": "Hidden" } },
          { name: "Approval level 1", actor: ROLE, field_permissions: { Title: "Editable", Amount: "Editable", "Header Note": "Editable", Remarks: "Editable", "Control Flag": "Hidden" } },
          { name: "Approval level 2", actor: ROLE, field_permissions: { Remarks: "Editable" } },
          { name: "Post approval", actor: ROLE },
          { name: "Done" },
        ],
      },
    },
    {
      name: R.route,
      flowType: "Process",
      description: "Disposable rebase probe (P3): field-based assignees.",
      fields: [
        f("Title", "Text", { required: true }),
        f("L1 Approver", "User", { ref: "User" }),
        f("L2 Approvers", "MultiUser", { ref: "User" }),
        f("L3 Approver", "User", { ref: "User" }),
        f("L3 Required", "Text"),
        f("Note", "Text"),
      ],
      workflow: {
        steps: [
          { name: "Request", actor: ROLE },
          { name: "Field user step" },
          { name: "Field multi step" },
          { name: "Field plus role step", actor: EMPTY },
          { name: "Initiator step" },
          { name: "Conditional field step", condition: 'L3_Required = "Yes"' },
          { name: "Blank field step" },
          { name: "Done" },
        ],
      },
    },
    {
      name: R.twin,
      flowType: "Process",
      description: "Disposable rebase probe (P4): step SLA from a value and an overdue twin step.",
      fields: [
        f("Title", "Text", { required: true }),
        f("SLA Days", "Number"),
        f("L1 Approver", "User", { ref: "User" }),
        f("L1 Escalation", "User", { ref: "User" }),
        f("SLA Breached L1", "Select", { list: LISTS.yesNo.name }),
        f("Remarks", "Textarea"),
      ],
      workflow: {
        steps: [
          { name: "Request", actor: ROLE },
          { name: "Approval level 1", field_permissions: { "SLA Breached L1": "Editable", Remarks: "Editable" } },
          { name: "Approval level 1 overdue", condition: 'SLA_Breached_L1 = "Yes"', field_permissions: { Remarks: "Editable" } },
          { name: "Approval level 2", actor: ROLE },
          { name: "Done" },
        ],
      },
    },
    {
      name: R.loops,
      flowType: "Process",
      description: "Disposable rebase probe (P6): multi-select parallel branches, goto loop, send-back.",
      fields: [
        f("Title", "Text", { required: true }),
        f("Finance Decision", "Multiselect", { list: LISTS.decision.name }),
        f("Rework Code", "Number"),
        f("Remarks", "Textarea"),
      ],
      workflow: {
        steps: [
          { name: "Request", actor: ROLE },
          { name: "Execution", actor: ROLE },
          { name: "Finance review", actor: ROLE, field_permissions: { "Finance Decision": "Editable", "Rework Code": "Editable", Remarks: "Editable" } },
          { name: "Finance branches", branches: [
            { name: "Proof branch", steps: [{ name: "Proof rework", actor: ROLE, condition: 'HAS(Finance_Decision, "Insufficient proof")' }] },
            { name: "Master data branch", steps: [{ name: "Master data fix", actor: ROLE, condition: 'HAS(Finance_Decision, "Master data correction")' }] },
          ] },
          { name: "Posting approval", actor: ROLE },
          { name: "Done" },
        ],
      },
    },
    {
      name: R.account,
      flowType: "Form",
      description: "Disposable rebase probe (P9): self-reference and Multiselect.",
      fields: [
        f("Account Name", "Text", { required: true }),
        f("Account Code", "Text"),
        f("Parent Chain", "Reference", { ref: R.account, lookup: [{ name: "Account Name", type: "Text" }] }),
        f("Suspected Units", "Multiselect", { list: LISTS.units.name }),
      ],
    },
  ];
  return {
    app: { name: "Promotion Management - POC" },
    roles: [{ name: ROLE }, { name: EMPTY }],
    lists: Object.values(LISTS),
    forms,
    childTables: [],
    permissions: forms.map((x) => ({ role: ROLE, model: x.name, level: "Editable", scope: "all" })),
    pages: [],
  };
}

/** What the engine cannot author, per process (applied after the engine publish by workflow-ext.mjs). */
export const EXT = {
  [R.perms]: { buttons: { Reject: { "Approval level 1": "Hidden", "Approval level 2": null, "Post approval": "Hidden" } } },
  [R.route]: {
    assignees: {
      "Field user step": [{ field: "L1_Approver" }],
      "Field multi step": [{ field: "L2_Approvers" }],
      "Field plus role step": [{ field: "L1_Approver" }],
      "Initiator step": [{ field: "_created_by" }],
      "Conditional field step": [{ field: "L3_Approver" }],
      "Blank field step": [{ field: "L3_Approver" }],
    },
  },
  [R.twin]: {
    assignees: { "Approval level 1": [{ field: "L1_Approver" }], "Approval level 1 overdue": [{ field: "L1_Approver" }, { field: "L1_Escalation" }] },
    sla: { "Approval level 1": "SLA_Days * 60 * 24" },
  },
  [R.loops]: { gotos: [{ name: "Back to finance review", after: "Finance branches", target: "Finance review", condition: "Rework_Code = 1" }] },
};
