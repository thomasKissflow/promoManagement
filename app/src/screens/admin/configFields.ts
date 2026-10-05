// The field lists of every configuration and master editor, and the blank row a new one starts from. Field lists are
// data: configFields.test.ts round-trips every seeded row through them, so an editor can never silently change a value
// it shows. A new row carries exactly the seeded shape (the services refuse a stray or a missing field).
import { CONFIG_LABELS, POSITIONS, type ConfigRow, type World } from "@/domain/types";
import type { ConfigRowInput, EditableConfigKey, EditableMasterKey } from "@/services/contracts";
import { RECIPIENT_OPTIONS, recipientKey, recipientText, type HubSlice } from "./config.logic";
import { optionsOf, type FieldDef, type FieldOption } from "./configForm.logic";

const L = CONFIG_LABELS;

export interface FieldSection {
  title?: string;
  /** Folded under "Advanced" (§3.3: the directory shows sales unit, principal and customer group up front). */
  advanced?: boolean;
  fields: FieldDef[];
}

const COUNTRY = { re: /^[A-Z]{2}$/, message: "Use a two-letter country code such as AE." };
const CURRENCY = { re: /^[A-Z]{3}$/, message: "Use a three-letter currency code such as AED." };
const CLASS_CODE = { re: /^[a-z0-9_]+$/, message: "Use lower case letters, digits and underscores, such as standard." };

const named = (xs: ReadonlyArray<{ id: string; name: string }>): FieldOption[] => [...xs].sort((a, b) => a.name.localeCompare(b.name)).map((x) => ({ value: x.id, label: x.name }));
const activeNamed = (xs: ReadonlyArray<{ id: string; name: string; status: string }>, keep: ReadonlyArray<string | null> = []) => named(xs.filter((x) => x.status === "active" || keep.includes(x.id)));
const levelOptions = (): FieldOption[] => ([1, 2, 3, 4] as const).map((n) => ({ value: String(n), label: `Level ${n}`, raw: n }));
const yesNo = (): FieldOption[] => [{ value: "yes", label: "Yes", raw: true }, { value: "no", label: "No", raw: false }];
const TIERS: FieldOption[] = [{ value: "strategic", label: "Strategic" }, { value: "key", label: "Key" }, { value: "standard", label: "Standard" }];

/** Distributor people, active first; a person who has left is still shown (and labelled) on rows that name them. */
function personOptions(w: Pick<World, "people">, keep: ReadonlyArray<string | null> = []): FieldOption[] {
  return w.people
    .filter((p) => p.orgKind === "distributor" && ((p.status ?? "active") === "active" || keep.includes(p.id)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ value: p.id, label: (p.status ?? "active") === "active" ? `${p.name} · ${p.title}` : `${p.name} (${L.personStatus[p.status ?? "active"].toLowerCase()})` }));
}

function taxClassCodes(w: Pick<HubSlice, "taxClasses">, keep: string | null): FieldOption[] {
  const codes = [...new Set(w.taxClasses.filter((t) => t.status === "active" || t.classCode === keep).map((t) => t.classCode))];
  return codes.map((c) => ({ value: c, label: w.taxClasses.find((t) => t.classCode === c)?.name ?? c }));
}

/** The editor's sections for a configuration row (existing rows keep their business key read-only). */
export function configFields<K extends EditableConfigKey>(collection: K, w: HubSlice, row: Partial<ConfigRow<K>>): FieldSection[] {
  const r = row as Record<string, unknown>;
  const isNew = r.id === undefined;
  const keep = (k: string) => [(r[k] as string | null | undefined) ?? null];
  switch (collection) {
    case "legalEntities":
      return [{ fields: [
        { kind: "text", path: "code", label: "Entity code", required: true, upper: true, mono: true },
        { kind: "text", path: "name", label: "Entity name", required: true },
        { kind: "text", path: "country", label: "Country", required: true, upper: true, pattern: COUNTRY, help: "ISO two-letter code" },
        { kind: "text", path: "currency", label: "Currency", required: true, upper: true, pattern: CURRENCY, help: "Amounts on screen stay in AED for the demo" },
        { kind: "select", path: "defaultTaxClass", label: "Default tax class", options: taxClassCodes(w, (r.defaultTaxClass as string) ?? null), help: "Used when a line has no class of its own" }
      ] }];
    case "salesUnits":
      return [{ fields: [
        { kind: "text", path: "code", label: "Unit code", required: true, upper: true, mono: true },
        { kind: "text", path: "name", label: "Unit name", required: true },
        { kind: "select", path: "unitType", label: "Unit type", options: optionsOf(L.unitType), nullable: true, blank: "Not set" },
        { kind: "select", path: "legalEntityId", label: "Legal entity", options: activeNamed(w.legalEntities, keep("legalEntityId")) }
      ] }];
    case "activityTypes":
      return [{ fields: [
        { kind: "text", path: "code", label: "Type code", required: true, upper: true, mono: true },
        { kind: "text", path: "name", label: "Type name", required: true },
        { kind: "select", path: "activityClass", label: "Activity class", options: optionsOf(L.activityClass) },
        { kind: "select", path: "postingClass", label: "Posting class", options: optionsOf(L.postingClass), help: "Drives the posting rules" },
        { kind: "select", path: "proofRule", label: "Proof rule", options: optionsOf(L.proofRule), help: "What the evidence gate expects" },
        { kind: "multi", path: "optionalSteps", label: "Optional steps", options: optionsOf(L.optionalStep) },
        { kind: "text", path: "notes", label: "Notes", multiline: true }
      ] }];
    case "approvalRules":
      return [
        { fields: [
          { kind: "text", path: "name", label: "Rule name", required: true },
          { kind: "select", path: "process", label: "Process", options: optionsOf(L.ruleProcess) },
          { kind: "number", path: "order", label: "Order", int: true, min: 0, help: "Rules are listed in this order; every matching rule applies" }
        ] },
        { title: "When it applies", fields: [
          { kind: "number", path: "cofundingMin", label: "Co-funding from", min: 0, max: 100, unit: "%" },
          { kind: "number", path: "cofundingMax", label: "Co-funding to", min: 0, max: 100, unit: "%", help: "Inclusive. Below 100% is 0 to 99.99" },
          { kind: "select", path: "principalWorkspace", label: "Principal workspace", options: optionsOf(L.workspace) },
          { kind: "number", path: "amountMin", label: "Amount from", min: 0, nullable: true, unit: "AED", help: "Blank: no lower bound" },
          { kind: "number", path: "amountMax", label: "Amount to", min: 0, nullable: true, unit: "AED", help: "Blank: no upper bound" },
          { kind: "number", path: "utilisationMin", label: "Envelope use at least", min: 0, max: 100, nullable: true, unit: "%", help: "After the plan; blank: any" },
          { kind: "select", path: "activityTypeId", label: "Activity type", options: activeNamed(w.activityTypes, keep("activityTypeId")), nullable: true, blank: "Any type" },
          { kind: "select", path: "customerGroup", label: "Customer group", options: optionsOf(L.customerGroup), nullable: true, blank: "Any group" },
          { kind: "select", path: "accountTier", label: "Account tier", options: TIERS, nullable: true, blank: "Any tier" }
        ] },
        { title: "What it requires", fields: [
          ...([0, 1, 2, 3] as const).map((i): FieldDef => ({ kind: "select", path: `levelModes.${i}`, label: `Level ${i + 1}`, options: optionsOf(L.levelMode) })),
          { kind: "select", path: "fundsMode", label: "Funds review", options: optionsOf(L.fundsMode) },
          { kind: "select", path: "principalMode", label: "Principal approval", options: optionsOf(L.principalMode) }
        ] },
        { title: "Dates and notes", fields: [
          { kind: "date", path: "effectiveFrom", label: "Effective from" },
          { kind: "date", path: "effectiveTo", label: "Effective to", nullable: true, help: "Blank: open-ended" },
          { kind: "text", path: "notes", label: "Notes", multiline: true, help: "For people; never parsed" }
        ] }
      ];
    case "approverDirectory":
      return [
        { fields: [
          { kind: "text", path: "key", label: "Directory key", mono: true, readOnly: true, help: isNew ? "Given on save, such as DIR-22" : "Fixed once the row exists" },
          { kind: "select", path: "position", label: "Position", options: POSITIONS.map((p) => ({ value: p.key, label: p.label })) },
          { kind: "select", path: "roleType", label: "Role type", options: optionsOf(L.directoryRoleType) },
          { kind: "select", path: "personId", label: "Person", options: personOptions(w, keep("personId")), help: "One person per row; joint approvers are rows with the same scope and priority" }
        ] },
        { title: "Scope (blank means All)", fields: [
          { kind: "select", path: "salesUnitId", label: "Sales unit", options: activeNamed(w.salesUnits, keep("salesUnitId")), nullable: true, blank: "All" },
          { kind: "select", path: "principalId", label: "Principal", options: named(w.principals), nullable: true, blank: "All" },
          { kind: "select", path: "customerGroup", label: "Customer group", options: optionsOf(L.customerGroup), nullable: true, blank: "All" }
        ] },
        { title: "Advanced", advanced: true, fields: [
          { kind: "select", path: "processScope", label: "Process", options: optionsOf(L.directoryScope) },
          { kind: "select", path: "legalEntityId", label: "Legal entity", options: activeNamed(w.legalEntities, keep("legalEntityId")), nullable: true, blank: "All" },
          { kind: "select", path: "outletClass", label: "Outlet class", options: optionsOf(L.outletClass), nullable: true, blank: "All" },
          { kind: "text", path: "customerChain", label: "Customer chain", nullable: true, upper: true, mono: true, help: "Chain code; blank: All" },
          { kind: "select", path: "customerAccountId", label: "Customer account", options: named(w.retailPartners), nullable: true, blank: "All" },
          { kind: "number", path: "priority", label: "Priority", int: true, min: 0, help: "Lower wins among rows of the same specificity" },
          { kind: "date", path: "effectiveFrom", label: "Effective from" },
          { kind: "date", path: "effectiveTo", label: "Effective to", nullable: true, help: "Blank: open-ended" },
          { kind: "select", path: "source", label: "Source", options: optionsOf(L.directorySource) },
          { kind: "text", path: "notes", label: "Notes", multiline: true }
        ] }
      ];
    case "delegations":
      return [
        { fields: [
          { kind: "select", path: "fromPersonId", label: "Person away", options: personOptions(w, keep("fromPersonId")) },
          { kind: "select", path: "toPersonId", label: "Covered by", options: personOptions(w, keep("toPersonId")) },
          { kind: "select", path: "kind", label: "Kind", options: optionsOf(L.delegationKind), help: "A handover routes like an open-ended cover for now; retire and re-add the directory rows by hand until Phase 6 (delegation)" },
          { kind: "date", path: "startDate", label: "Start date" },
          { kind: "date", path: "endDate", label: "Last day", nullable: true, help: "Inclusive; blank only for a handover" }
        ] },
        { title: "Filters (blank means every one the person holds)", fields: [
          { kind: "select", path: "position", label: "Position", options: POSITIONS.map((p) => ({ value: p.key, label: p.label })), nullable: true, blank: "Every position" },
          { kind: "select", path: "salesUnitId", label: "Sales unit", options: activeNamed(w.salesUnits, keep("salesUnitId")), nullable: true, blank: "Every unit" },
          { kind: "bool", path: "reassignOpenTasks", label: "Reassign open tasks", on: "Open tasks move to the cover", off: "Only new resolutions use the cover" }
        ] }
      ];
    case "notificationRules":
      return [
        { fields: [
          { kind: "text", path: "code", label: "Rule code", mono: true, readOnly: true, help: isNew ? "Given on save, such as NTF-23" : "Fixed once the rule exists" },
          { kind: "select", path: "event", label: "Event", options: optionsOf(L.notificationEvent) },
          { kind: "multi", path: "recipients", label: "Recipients", min: 1, ordered: true, options: RECIPIENT_OPTIONS.map((x) => ({ value: recipientKey(x), label: recipientText(x), raw: x })) },
          { kind: "select", path: "channel", label: "Channel", options: optionsOf(L.notificationChannel), help: "Email is simulated: it goes to the notification log" },
          { kind: "number", path: "daysOffset", label: "Days offset", int: true, help: "Negative: before a due date" },
          { kind: "bool", path: "active", label: "Active", on: "Sends", off: "Off" }
        ] },
        { title: "Message (tokens such as {{activity}} are filled in)", fields: [
          { kind: "text", path: "subjectEn", label: "Subject (English)", required: true },
          { kind: "text", path: "bodyEn", label: "Text (English)", required: true, multiline: true },
          { kind: "text", path: "subjectAr", label: "Subject (Arabic)", lang: "ar", dir: "rtl" },
          { kind: "text", path: "bodyAr", label: "Text (Arabic)", multiline: true, lang: "ar", dir: "rtl" }
        ] }
      ];
    case "stageMap":
      return [
        { fields: [
          { kind: "text", path: "stageCode", label: "Stage code", mono: true, readOnly: true },
          { kind: "text", path: "nativeStepName", label: "Native step name", readOnly: true, help: "Neutral and frozen: Kissflow keys the step on it" },
          { kind: "text", path: "label", label: "Business label", required: true, help: "Shown in the Custom UI only" },
          { kind: "select", path: "spineStage", label: "Lifecycle stage", options: optionsOf(L.spineStage) },
          { kind: "select", path: "approvalLevel", label: "Approval level", options: levelOptions(), nullable: true, blank: "Not a level stage" },
          { kind: "select", path: "position", label: "Position", options: POSITIONS.map((p) => ({ value: p.key, label: p.label })), nullable: true, blank: "None" }
        ] },
        { title: "ERP statuses (placeholders until mapped)", fields: [
          { kind: "text", path: "erpStatus", label: "ERP status", nullable: true, mono: true },
          { kind: "text", path: "erpSendBackStatus", label: "ERP send-back status", nullable: true, mono: true },
          { kind: "text", path: "erpCancelStatus", label: "ERP cancel status", nullable: true, mono: true },
          { kind: "select", path: "cancelPhase", label: "Cancel phase", options: optionsOf(L.cancelPhase), nullable: true, blank: "None" },
          { kind: "select", path: "openClosed", label: "Open or closed", options: optionsOf(L.openClosed) },
          { kind: "number", path: "sortOrder", label: "Sort order", int: true }
        ] }
      ];
    case "taxClasses":
      return [{ fields: [
        { kind: "text", path: "classCode", label: "Class code", required: true, mono: true, pattern: CLASS_CODE },
        { kind: "text", path: "name", label: "Class name", required: true },
        { kind: "text", path: "country", label: "Country", required: true, upper: true, pattern: COUNTRY },
        { kind: "select", path: "kind", label: "Tax kind", options: optionsOf(L.taxKind) },
        { kind: "number", path: "ratePct", label: "Rate", min: 0, max: 100, unit: "%", help: "Only a standard-rate class is above 0%" },
        { kind: "text", path: "taxCode", label: "Tax code", required: true, upper: true, mono: true, help: "Neutral placeholder until the customer maps its own" }
      ] }];
    case "glAccounts":
      return [{ fields: [
        { kind: "select", path: "component", label: "Posting component", options: optionsOf(L.glComponent) },
        { kind: "text", path: "name", label: "Account name", required: true },
        { kind: "text", path: "account", label: "Account number", required: true, upper: true, mono: true },
        { kind: "text", path: "documentType", label: "Document type", required: true, upper: true, mono: true },
        { kind: "text", path: "postingKey", label: "Posting key", required: true, upper: true, mono: true },
        { kind: "text", path: "taxCode", label: "Tax code", required: true, upper: true, mono: true }
      ] }];
    case "postingRules":
      return [
        { title: "Key", fields: [
          { kind: "select", path: "kind", label: "Rule kind", options: optionsOf(L.postingRuleKind) },
          { kind: "select", path: "principalOrigin", label: "Principal origin", options: optionsOf(L.principalOrigin), nullable: true, blank: "Not used" },
          { kind: "select", path: "postingClass", label: "Posting class", options: optionsOf(L.postingClass), nullable: true, blank: "Not used" },
          { kind: "select", path: "fundCheck", label: "Fund check", options: optionsOf(L.fundCheck), nullable: true, blank: "Not used" },
          { kind: "text", path: "entityCountry", label: "Entity country", nullable: true, upper: true, pattern: COUNTRY },
          { kind: "text", path: "customerCountry", label: "Customer country", nullable: true, upper: true, pattern: COUNTRY }
        ] },
        { title: "Output", fields: [
          { kind: "select", path: "method", label: "Recovery method", options: optionsOf(L.recoveryMethod), nullable: true, blank: "Not used" },
          { kind: "text", path: "documentType", label: "Document type", nullable: true, upper: true, mono: true },
          { kind: "text", path: "postingKey", label: "Posting key", nullable: true, upper: true, mono: true },
          { kind: "select", path: "debitNoteRequired", label: "Debit note required", options: yesNo(), nullable: true, blank: "Not used" },
          { kind: "text", path: "taxCode", label: "Tax code", nullable: true, upper: true, mono: true },
          { kind: "select", path: "taxCalculated", label: "Tax calculated", options: yesNo(), nullable: true, blank: "Not used" },
          { kind: "text", path: "notes", label: "Notes", multiline: true }
        ] }
      ];
    case "principalMargins":
      return [{ fields: [
        { kind: "select", path: "principalId", label: "Principal", options: named(w.principals) },
        { kind: "select", path: "activityClass", label: "Activity class", options: optionsOf(L.activityClass), nullable: true, blank: "None (one type instead)" },
        { kind: "select", path: "activityTypeId", label: "Activity type", options: activeNamed(w.activityTypes, keep("activityTypeId")), nullable: true, blank: "None (a whole class instead)", help: "A type row beats a class row" },
        { kind: "number", path: "marginPct", label: "Margin", min: 0, max: 100, unit: "%" }
      ] }];
    case "disputeRoutes":
      return [{ fields: [
        { kind: "select", path: "reason", label: "Reason", options: optionsOf(L.disputeReason), readOnly: !isNew },
        { kind: "text", path: "label", label: "Route name", required: true },
        { kind: "select", path: "category", label: "Category", options: optionsOf(L.disputeCategory) },
        { kind: "select", path: "counterparty", label: "Counterparty", options: optionsOf(L.counterparty) },
        { kind: "select", path: "routeTo", label: "Route to", options: optionsOf(L.routeTo) },
        { kind: "bool", path: "requiresExtraApproval", label: "Extra approval", on: "Level 4 approves the settlement", off: "No extra approval" },
        { kind: "number", path: "slaDays", label: "SLA", int: true, min: 1, unit: "days" },
        { kind: "bool", path: "active", label: "Active", on: "In use", off: "Off" }
      ] }];
  }
  return [];
}

const dayStart = (asOf: string) => `${asOf.slice(0, 10)}T00:00:00+04:00`;

/** The row a new entry starts from: the seeded shape, sensible defaults, no id (the services give it). */
export function blankRow<K extends EditableConfigKey>(collection: K, w: HubSlice, asOf: string, extra: Partial<ConfigRow<K>> = {}): ConfigRowInput<K> {
  const entity = w.legalEntities.find((e) => e.status === "active");
  const firstApprover = w.people.find((p) => p.role === "approver" && (p.status ?? "active") === "active");
  const rows: { [C in EditableConfigKey]: ConfigRowInput<C> } = {
    legalEntities: { code: "", name: "", country: entity?.country ?? "AE", currency: entity?.currency ?? "AED", defaultTaxClass: entity?.defaultTaxClass ?? "standard", status: "active" },
    salesUnits: { code: "", name: "", unitType: "region", legalEntityId: entity?.id ?? "", status: "active" },
    activityTypes: { code: "", activityClass: "promotion", name: "", postingClass: "discount", proofRule: "document", optionalSteps: [], status: "active", notes: "" },
    approvalRules: {
      name: "", preset: "custom", process: "activity", order: (Math.max(0, ...w.approvalRules.map((r) => r.order)) + 10), cofundingMin: 0, cofundingMax: 100, principalWorkspace: "any", amountMin: null, amountMax: null,
      utilisationMin: null, activityTypeId: null, customerGroup: null, accountTier: null, levelModes: ["off", "off", "off", "off"], fundsMode: "off", principalMode: "off", effectiveFrom: dayStart(asOf), effectiveTo: null,
      status: "active", notes: ""
    },
    approverDirectory: {
      key: "", processScope: "all", position: "key_account_lead", roleType: "primary", personId: firstApprover?.id ?? "", legalEntityId: null, salesUnitId: null, principalId: null, customerGroup: null,
      outletClass: null, customerChain: null, customerAccountId: null, priority: 100, effectiveFrom: dayStart(asOf), effectiveTo: null, status: "active", source: "manual", notes: ""
    },
    delegations: {
      fromPersonId: "", toPersonId: "", kind: "cover", position: null, salesUnitId: null, startDate: dayStart(asOf), endDate: null, reassignOpenTasks: true, status: "planned", appliedOn: null, revertedOn: null, log: []
    },
    notificationRules: { code: "", event: "submitted", recipients: [{ kind: "initiator" }], channel: "in_app", subjectEn: "", bodyEn: "", subjectAr: "", bodyAr: "", daysOffset: 0, active: true },
    stageMap: {
      process: "activity", stageCode: "", nativeStepId: null, nativeStepName: null, label: "", spineStage: "request", approvalLevel: null, position: null, overdueTwinOf: null, erpStatus: null, erpSendBackStatus: null,
      erpCancelStatus: null, cancelPhase: null, openClosed: "open", sortOrder: 0, status: "active"
    },
    taxClasses: { classCode: "", name: "", country: entity?.country ?? "AE", kind: "standard", ratePct: 0, taxCode: "", status: "active" },
    glAccounts: { component: "distributor_share", name: "", account: "", documentType: "", postingKey: "", taxCode: "", status: "active" },
    postingRules: {
      kind: "recovery", principalOrigin: "local", postingClass: "discount", fundCheck: "na", entityCountry: null, customerCountry: null, method: "debit_note", documentType: null, postingKey: null,
      debitNoteRequired: true, taxCode: null, taxCalculated: null, status: "active", notes: ""
    },
    principalMargins: { principalId: w.principals[0]?.id ?? "", activityClass: "promotion", activityTypeId: null, marginPct: 0, status: "active" },
    disputeRoutes: { reason: "missing_evidence", label: "", category: "finance", counterparty: "both", routeTo: "finance", requiresExtraApproval: false, slaDays: 10, active: true }
  };
  return { ...rows[collection], ...extra } as ConfigRowInput<K>;
}

// ── masters (design v2 §5: Masters are editable) ─────────────────────────────────────────────────────────────
const CADENCE: FieldOption[] = [{ value: "per_activity", label: "Per activity" }, { value: "monthly", label: "Monthly" }, { value: "both", label: "Both" }];

export function masterFields(collection: EditableMasterKey, w: Pick<HubSlice, "legalEntities" | "salesUnits">, row: Record<string, unknown>): FieldDef[] {
  if (collection === "principals") {
    return [
      { kind: "text", path: "originCountry", label: "Origin country", required: true, upper: true, pattern: COUNTRY, help: "Local when it equals the entity's country, otherwise Foreign" },
      { kind: "bool", path: "workspaceAccess", label: "Workspace access", on: "Principal steps run", off: "No principal steps" },
      { kind: "bool", path: "taxApplicable", label: "Principal tax", on: "Applies to recovery debit notes", off: "Not applicable" },
      { kind: "text", path: "supplierAccount", label: "Supplier account", nullable: true, upper: true, mono: true },
      { kind: "text", path: "fundAccount", label: "Fund account", nullable: true, upper: true, mono: true, help: "Blank: no fund draws (fund check NA)" },
      { kind: "select", path: "checkpoint", label: "Agreement checkpoint", options: optionsOf(L.checkpoint) },
      { kind: "select", path: "claimPackCadence", label: "Claim pack cadence", options: CADENCE },
      { kind: "text", path: "reportingExpectation", label: "Reporting expectation", required: true, multiline: true }
    ];
  }
  if (collection === "retailPartners") {
    return [
      { kind: "select", path: "tier", label: "Account tier", options: TIERS },
      { kind: "select", path: "legalEntityId", label: "Legal entity", options: activeNamed(w.legalEntities, [(row.legalEntityId as string) ?? null]) },
      { kind: "select", path: "salesUnitId", label: "Sales unit", options: activeNamed(w.salesUnits, [(row.salesUnitId as string) ?? null]) },
      { kind: "select", path: "customerGroup", label: "Customer group", options: optionsOf(L.customerGroup) },
      { kind: "select", path: "outletClass", label: "Outlet class", options: optionsOf(L.outletClass) },
      { kind: "text", path: "chainCode", label: "Chain code", nullable: true, upper: true, mono: true, help: "Blank: an account with no chain" },
      { kind: "text", path: "settlementAccount", label: "Settlement account", nullable: true, upper: true, mono: true },
      { kind: "text", path: "originCountry", label: "Customer country", required: true, upper: true, pattern: COUNTRY },
      { kind: "select", path: "engagement", label: "Engagement", options: optionsOf(L.engagement), help: "Portal: accepts in the app; offline: the distributor records it" }
    ];
  }
  const external = row.orgKind !== "distributor";
  return [
    { kind: "text", path: "title", label: "Job title", required: true },
    { kind: "select", path: "status", label: "Status", options: optionsOf(L.personStatus), help: "Inactive or left people are ignored when approvers are resolved" },
    ...(external ? [{ kind: "select", path: "contactRole", label: "Contact role", options: optionsOf(L.contactRole), nullable: true, blank: "None" } satisfies FieldDef] : [])
  ];
}
