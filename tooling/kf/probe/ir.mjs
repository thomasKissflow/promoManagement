// Phase 3 capability probes: the App-Spec IR for the disposable "ZZ Probe" sandbox flows.
// Staged so the circular link publishes in order:
//   A  role + Promotion process (child table, embedded aggregate, conditions, parallel) + SequenceNumber flows
//   B  + the separate line dataform (Reference → Promotion, Geolocation)
//   C  + the cross-flow aggregate on the Promotion (SUM of line-dataform amounts for THIS item)
//   D  + two FIELD formulas with ">" and ">=" on the line dataform (does the comparison-category fix that
//        repairs step conditions also repair field formulas? CAFM saw them return null)
// Every flow/role name starts with "ZZ Probe " (disposable). No Selects, so no lists are created.
export const ROLE = "ZZ Probe Role";
export const NAMES = {
  promo: "ZZ Probe Promotion",
  lines: "ZZ Probe Promo Lines", // embedded child table of the Promotion
  lineForm: "ZZ Probe Promo Line", // separate dataform
  seqProc: "ZZ Probe Seq Process",
  seqForm: "ZZ Probe Seq Form",
  board: "ZZ Probe Board", // built by q7-board.mjs (not in this IR: applyIR drops the board's Summary field)
};
export const THRESHOLD = 50000;

const f = (name, type, extra = {}) => ({ name, type, ...extra });

export function probeIR(stage = "A") {
  const promoFields = [
    f("Promo Title", "Text", { required: true, section: "Header" }),
    f("Amount", "Number", { section: "Header" }),
    // runtime-safe ">= threshold" (CAFM: ">" / ">=" return null inside FIELD formulas; ABS and "=" work)
    f("Over Threshold", "Number", { section: "Header", formula: `IF(ABS(Amount - ${THRESHOLD}) = Amount - ${THRESHOLD}, 1, 0)` }),
    f("Lines Total", "Number", { section: "Totals", aggregate: { fn: "SUM", over: NAMES.lines, field: "Line Amount" } }),
  ];
  if (stage === "C" || stage === "D")
    promoFields.push(f("Line Records Total", "Number", { section: "Line Records", aggregate: { fn: "SUM", over: NAMES.lineForm, field: "Line Amount", flowType: "Form", match: { field: "Promotion" } } }));

  const forms = [
    {
      name: NAMES.promo,
      flowType: "Process",
      description: "Disposable Phase 3 probe: child table, aggregates, step conditions, parallel branch.",
      fields: promoFields,
      workflow: {
        steps: [
          { name: "Submit", actor: ROLE },
          { name: "Finance Review GT", actor: ROLE, condition: `Amount > ${THRESHOLD}` },
          { name: "Finance Review EQ", actor: ROLE, condition: "Over_Threshold = 1" },
          { name: "Parallel Review", branches: [
            { name: "Trade Branch", steps: [{ name: "Trade Review", actor: ROLE }] },
            { name: "Category Branch", steps: [{ name: "Category Review", actor: ROLE }] },
          ] },
          { name: "Final Approval", actor: ROLE },
          { name: "Closed" },
        ],
      },
    },
    {
      name: NAMES.lines,
      flowType: "Form",
      fields: [f("SKU", "Text"), f("Qty", "Number"), f("Unit Price", "Number"), f("Line Amount", "Number", { formula: "Qty * Unit_Price" })],
    },
    {
      name: NAMES.seqProc,
      flowType: "Process",
      description: "Disposable Phase 3 probe: SequenceNumber on a process.",
      fields: [f("Seq Title", "Text", { required: true }), f("Request No", "SequenceNumber", { prefix: "ZPS-", padding: "0001" })],
      workflow: { steps: [{ name: "Raise", actor: ROLE }, { name: "Review", actor: ROLE }, { name: "Done" }] },
    },
    {
      name: NAMES.seqForm,
      flowType: "Form",
      description: "Disposable Phase 3 probe: SequenceNumber on a dataform.",
      fields: [f("Seq Label", "Text", { required: true }), f("Form No", "SequenceNumber", { prefix: "ZPF-", padding: "0001" })],
    },
  ];
  if (stage !== "A")
    forms.push({
      name: NAMES.lineForm,
      flowType: "Form",
      description: "Disposable Phase 3 probe: line records in a separate dataform referencing the Promotion item.",
      fields: [
        f("Line Label", "Text", { required: true }),
        f("Promotion", "Reference", { ref: NAMES.promo, lookup: [{ name: "Promo Title", type: "Text" }] }),
        f("SKU", "Text"),
        f("Qty", "Number"),
        f("Unit Price", "Number"),
        f("Line Amount", "Number"),
        f("Store Location", "Geolocation"),
        ...(stage === "D" ? [f("Big Line GT", "Number", { formula: "IF(Line_Amount > 100, 1, 0)" }), f("Big Line GE", "Number", { formula: "IF(Line_Amount >= 100, 1, 0)" })] : []),
      ],
    });

  const models = forms.filter((x) => x.name !== NAMES.lines).map((x) => x.name);
  return {
    app: { name: "Promotion Management - POC" },
    roles: [{ name: ROLE }],
    lists: [],
    forms,
    childTables: [{ parent: NAMES.promo, child: NAMES.lines, field: NAMES.lines }],
    permissions: models.map((model) => ({ role: ROLE, model, level: "Editable", scope: "all" })),
    pages: [],
  };
}
