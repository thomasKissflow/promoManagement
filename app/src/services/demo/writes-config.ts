// Writes for the configuration layer (rebase T1.3, design v2 §3): one row at a time, validated before anything is
// stored, retired instead of deleted, one activity entry per write (BR14). The same rules run on the demo store and on
// the Kissflow services (whose writer then carries the change to the configuration flows).
//
// Why each value is checked against its list here: Kissflow accepts a Select value outside its list with 200 and
// silently clears the field (probe P9), so a bad value must never reach the writer.
import {
  APPROVAL_LEVELS, APPROVAL_PRESETS, CONFIG_ID_FROM_KEY, LOCKED_POLICY_KEYS, CONFIG_LABELS, CONFIG_POLICY_DEFAULTS, CONFIG_RECORD_KIND, NOTIFICATION_RECIPIENT_KINDS, type Actor, type ConfigRow, type NotificationLogEntry,
  type Delegation, type DirectoryRow, type PolicyKey, type PolicySetting, type PolicyValues, type World
} from "@/domain/types";
import { delegationIssues, directoryRowIssues, type ConfigIssue } from "@/domain/engines";
import { isCanonicalIso } from "@/lib/time";
import type { ConfigApi, ConfigRowInput, EditableConfigKey, RetirableConfigKey } from "../contracts";
import { configRowActive } from "../reads";
import { copyOf, human, invalid, log, must, nextNumber, refuse } from "./support";
import type { WriteStore } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const L = CONFIG_LABELS;
const keysOf = (labels: Record<string, string>): readonly string[] => Object.keys(labels);

// ── field checks (each refuses with a message a screen can show as-is) ────────────────────────────────────────────
function text(r: Row, f: string, label: string, required = true): void {
  const v = r[f];
  if (typeof v !== "string") invalid(`The ${label} must be text.`);
  if (required && v.trim() === "") invalid(`The ${label} is required.`);
}
function optText(r: Row, f: string, label: string): void {
  if (r[f] !== null && typeof r[f] !== "string") invalid(`The ${label} must be text or blank.`);
}
function oneOf(r: Row, f: string, labels: Record<string, string>, label: string, nullable = false): void {
  const v = r[f];
  if (nullable && v === null) return;
  if (typeof v !== "string" || !keysOf(labels).includes(v)) invalid(`The ${label} must be one of: ${Object.values(labels).join(", ")}.`);
}
function number(r: Row, f: string, label: string, o: { min?: number; max?: number; int?: boolean; nullable?: boolean } = {}): void {
  const v = r[f];
  if (o.nullable === true && v === null) return;
  if (typeof v !== "number" || !Number.isFinite(v)) invalid(`The ${label} must be a number.`);
  if (o.int === true && !Number.isInteger(v)) invalid(`The ${label} must be a whole number.`);
  if (o.min !== undefined && v < o.min) invalid(`The ${label} must be ${o.min} or more.`);
  if (o.max !== undefined && v > o.max) invalid(`The ${label} must be ${o.max} or less.`);
}
function flag(r: Row, f: string, label: string): void {
  if (typeof r[f] !== "boolean") invalid(`The ${label} must be yes or no.`);
}
function iso(r: Row, f: string, label: string, nullable = false): void {
  const v = r[f];
  if (nullable && v === null) return;
  if (typeof v !== "string" || !isCanonicalIso(v)) invalid(`The ${label} must be a Dubai date and time such as 2026-07-01T00:00:00+04:00.`);
}
function country(r: Row, f: string, label: string, nullable = false): void {
  const v = r[f];
  if (nullable && v === null) return;
  if (typeof v !== "string" || !/^[A-Z]{2}$/.test(v)) invalid(`The ${label} must be a two-letter country code such as AE.`);
}
function idOrNull(r: Row, f: string, label: string): void {
  if (r[f] !== null && (typeof r[f] !== "string" || r[f] === "")) invalid(`The ${label} must name a record or be blank (All).`);
}
function uniqueIn(w: World, collection: EditableConfigKey, r: Row, f: string, label: string): void {
  const clash = (w[collection] as Row[]).find((x) => x.id !== r.id && String(x[f]).toLowerCase() === String(r[f]).toLowerCase());
  if (clash !== undefined) invalid(`Another row already uses the ${label} ${r[f]}.`);
}

/** Refuses with every error-level issue of an engine check, in one message. */
function refuseErrors(issues: readonly ConfigIssue[]): void {
  const errors = issues.filter((i) => i.level === "error");
  if (errors.length > 0) invalid(errors.map((i) => i.message).join(" "));
}

// ── per collection: how a row is named, keyed, checked, retired and brought back ───────────────────────────────────
interface Spec {
  label: string;
  /** New rows get `${prefix}${n}` unless the id derives from the business key. */
  prefix: string;
  name: (r: Row) => string;
  /** A business key that is unique and fixed once the row exists; `id` derives the row id from it when it is the id. */
  key?: { field: string; label: string; id?: (k: string) => string; next?: (w: World) => string };
  check: (r: Row, w: World) => void;
  retired: (r: Row) => boolean;
  retire: (r: Row, now: string) => void;
  restore?: (r: Row) => void;
}

const status = { retired: (r: Row) => r.status === "retired", retire: (r: Row) => (r.status = "retired"), restore: (r: Row) => (r.status = "active") };
const activeFlag = { retired: (r: Row) => r.active !== true, retire: (r: Row) => (r.active = false), restore: (r: Row) => (r.active = true) };
const statusOk = (r: Row) => oneOf(r, "status", L.configStatus, "status");

function checkRecipients(r: Row): void {
  if (!Array.isArray(r.recipients) || r.recipients.length === 0) invalid("A notification rule needs at least one recipient.");
  for (const x of r.recipients as Row[]) {
    if (x === null || typeof x !== "object" || !(NOTIFICATION_RECIPIENT_KINDS as readonly string[]).includes(x.kind)) invalid("Each recipient must be one of the known recipient kinds.");
    if (x.kind === "level_approvers" && !([...APPROVAL_LEVELS, "current", "previous"] as unknown[]).includes(x.level)) invalid("Level approvers need a level: 1 to 4, the current level or the previous one.");
    if (x.kind === "principal_contacts" && x.contactRole !== null && !keysOf(L.contactRole).includes(x.contactRole)) invalid(`A principal contact role must be blank or one of: ${Object.values(L.contactRole).join(", ")}.`);
    if (x.kind === "role_queue" && x.role !== "finance" && x.role !== "claims") invalid("A role queue is the finance or the claims queue.");
  }
}

const SPECS: Record<EditableConfigKey, Spec> = {
  legalEntities: {
    label: "legal entity", prefix: "le-", name: (r) => `${r.name} (${r.code})`, ...status,
    check: (r, w) => {
      text(r, "code", "entity code"), text(r, "name", "entity name"), country(r, "country", "country"), text(r, "currency", "currency");
      if (!/^[A-Z]{3}$/.test(r.currency)) invalid("The currency must be a three-letter code such as AED.");
      text(r, "defaultTaxClass", "default tax class"), statusOk(r), uniqueIn(w, "legalEntities", r, "code", "entity code");
    }
  },
  salesUnits: {
    label: "sales unit", prefix: "su-", name: (r) => `${r.name} (${r.code})`, ...status,
    check: (r, w) => {
      text(r, "code", "unit code"), text(r, "name", "unit name"), oneOf(r, "unitType", L.unitType, "unit type", true), text(r, "legalEntityId", "legal entity"), statusOk(r);
      uniqueIn(w, "salesUnits", r, "code", "unit code");
    }
  },
  activityTypes: {
    label: "activity type", prefix: "at-", name: (r) => `${r.name} (${r.code})`, ...status,
    check: (r) => {
      text(r, "code", "type code"), text(r, "name", "type name"), oneOf(r, "activityClass", L.activityClass, "activity class"), oneOf(r, "postingClass", L.postingClass, "posting class");
      oneOf(r, "proofRule", L.proofRule, "proof rule"), statusOk(r), text(r, "notes", "notes", false);
      if (!Array.isArray(r.optionalSteps) || r.optionalSteps.some((x: unknown) => typeof x !== "string" || !keysOf(L.optionalStep).includes(x)) || new Set(r.optionalSteps).size !== r.optionalSteps.length)
        invalid(`Optional steps must be distinct items of: ${Object.values(L.optionalStep).join(", ")}.`);
    }
  },
  approvalRules: {
    label: "approval rule", prefix: "rule-", name: (r) => r.name, ...status,
    check: (r) => {
      text(r, "name", "rule name"), oneOf(r, "preset", L.preset, "preset"), oneOf(r, "process", L.ruleProcess, "process"), number(r, "order", "order", { int: true, min: 0 });
      number(r, "cofundingMin", "lowest co-funding %", { min: 0, max: 100 }), number(r, "cofundingMax", "highest co-funding %", { min: 0, max: 100 });
      if (r.cofundingMin > r.cofundingMax) invalid("The lowest co-funding % must not be above the highest.");
      oneOf(r, "principalWorkspace", L.workspace, "principal workspace condition");
      number(r, "amountMin", "lowest amount", { min: 0, nullable: true }), number(r, "amountMax", "highest amount", { min: 0, nullable: true });
      if (r.amountMin !== null && r.amountMax !== null && r.amountMin > r.amountMax) invalid("The lowest amount must not be above the highest.");
      number(r, "utilisationMin", "envelope use %", { min: 0, max: 100, nullable: true }), idOrNull(r, "activityTypeId", "activity type");
      oneOf(r, "customerGroup", L.customerGroup, "customer group", true), oneOf(r, "accountTier", { strategic: "Strategic", key: "Key", standard: "Standard" }, "account tier", true);
      if (!Array.isArray(r.levelModes) || r.levelModes.length !== 4 || r.levelModes.some((m: unknown) => typeof m !== "string" || !keysOf(L.levelMode).includes(m)))
        invalid(`A rule sets all four levels, each one of: ${Object.values(L.levelMode).join(", ")}.`);
      oneOf(r, "fundsMode", L.fundsMode, "funds step"), oneOf(r, "principalMode", L.principalMode, "principal step");
      iso(r, "effectiveFrom", "start date"), iso(r, "effectiveTo", "end date", true);
      if (r.effectiveTo !== null && r.effectiveTo < r.effectiveFrom) invalid("The end date must not be before the start date.");
      statusOk(r), text(r, "notes", "notes", false);
    }
  },
  approverDirectory: {
    label: "approver directory row", prefix: "dir-", name: (r) => r.key, ...status,
    key: { field: "key", label: "directory key", id: CONFIG_ID_FROM_KEY.approverDirectory, next: (w) => nextNumber(w.approverDirectory.map((x) => x.key), "DIR-", 2) },
    check: (r, w) => {
      text(r, "key", "directory key"), oneOf(r, "processScope", L.directoryScope, "process scope"), oneOf(r, "position", L.position, "position"), oneOf(r, "roleType", L.directoryRoleType, "role type");
      text(r, "personId", "person");
      for (const [f, label] of [["legalEntityId", "legal entity"], ["salesUnitId", "sales unit"], ["principalId", "principal"], ["customerAccountId", "customer account"]] as const) idOrNull(r, f, label);
      oneOf(r, "customerGroup", L.customerGroup, "customer group", true), oneOf(r, "outletClass", L.outletClass, "outlet class", true), optText(r, "customerChain", "customer chain");
      number(r, "priority", "priority", { int: true, min: 0 }), iso(r, "effectiveFrom", "start date"), iso(r, "effectiveTo", "end date", true);
      if (r.effectiveTo !== null && r.effectiveTo < r.effectiveFrom) invalid("The end date must not be before the start date.");
      statusOk(r), oneOf(r, "source", L.directorySource, "source"), text(r, "notes", "notes", false);
      // The hub's own checks (§3.3 "Validation in the hub") run here too, so a save that skips the screen cannot store
      // a duplicate row or one for a person who does not exist. Warnings (shadowed, inactive person) stay warnings.
      refuseErrors(directoryRowIssues(r as DirectoryRow, w.approverDirectory, w.people));
    }
  },
  delegations: {
    label: "delegation", prefix: "dlg-", name: (r) => r.id,
    retired: (r) => r.status === "cancelled",
    retire: (r, now) => {
      if (r.status === "ended") refuse(`Delegation ${r.id} has already ended.`);
      r.status = "cancelled";
      if (r.appliedOn !== null && r.revertedOn === null) r.revertedOn = now;
    },
    check: (r, w) => {
      text(r, "fromPersonId", "person covered"), text(r, "toPersonId", "cover");
      if (r.fromPersonId === r.toPersonId) invalid("A person cannot cover for themselves.");
      oneOf(r, "kind", L.delegationKind, "kind"), oneOf(r, "position", L.position, "position", true), idOrNull(r, "salesUnitId", "sales unit");
      iso(r, "startDate", "start date"), iso(r, "endDate", "end date", true);
      if (r.kind === "cover" && r.endDate === null) invalid("A temporary cover needs an end date.");
      if (r.endDate !== null && r.endDate < r.startDate) invalid("The end date must not be before the start date.");
      flag(r, "reassignOpenTasks", "reassign open tasks"), oneOf(r, "status", L.delegationStatus, "status"), iso(r, "appliedOn", "applied date", true), iso(r, "revertedOn", "reverted date", true);
      if (!Array.isArray(r.log)) invalid("The delegation log must be a list.");
      // Status moves only through its own writes: cancel (retire, with a note) or the schedule; a save never sets it.
      const before = w.delegations.find((x) => x.id === r.id);
      if (before === undefined && r.status !== "planned" && r.status !== "active") invalid("A new cover starts as planned or active.");
      if (before !== undefined && before.status !== r.status) invalid(`A save does not change a cover's status (${L.delegationStatus[before.status]}); cancel it with a note instead.`);
      if (r.status === "planned" || r.status === "active") refuseErrors(delegationIssues(r as Delegation, w.delegations, w.approverDirectory, w.people));
    }
  },
  notificationRules: {
    label: "notification rule", prefix: "ntf-", name: (r) => r.code, ...activeFlag,
    key: { field: "code", label: "rule code", id: CONFIG_ID_FROM_KEY.notificationRules, next: (w) => nextNumber(w.notificationRules.map((x) => x.code), "NTF-", 2) },
    check: (r) => {
      text(r, "code", "rule code"), oneOf(r, "event", L.notificationEvent, "event"), checkRecipients(r), oneOf(r, "channel", L.notificationChannel, "channel");
      text(r, "subjectEn", "English subject"), text(r, "bodyEn", "English text"), text(r, "subjectAr", "Arabic subject", false), text(r, "bodyAr", "Arabic text", false);
      number(r, "daysOffset", "days offset", { int: true }), flag(r, "active", "active switch");
    }
  },
  stageMap: {
    label: "stage", prefix: "stg-", name: (r) => r.stageCode, ...status,
    key: { field: "stageCode", label: "stage code", id: CONFIG_ID_FROM_KEY.stageMap },
    check: (r, w) => {
      text(r, "stageCode", "stage code");
      if (!/^[A-Z][A-Z0-9]*(\.[A-Z0-9_]+)+$/.test(r.stageCode)) invalid("A stage code is upper case with a dot, such as ACT.L1.");
      oneOf(r, "process", L.stageProcess, "process"), optText(r, "nativeStepId", "native step id"), optText(r, "nativeStepName", "native step name"), text(r, "label", "business label");
      oneOf(r, "spineStage", L.spineStage, "lifecycle stage");
      if (r.approvalLevel !== null && !(APPROVAL_LEVELS as readonly unknown[]).includes(r.approvalLevel)) invalid("The approval level must be 1 to 4, or blank.");
      oneOf(r, "position", L.position, "position", true), optText(r, "overdueTwinOf", "overdue twin");
      for (const [f, label] of [["erpStatus", "ERP status"], ["erpSendBackStatus", "ERP send-back status"], ["erpCancelStatus", "ERP cancel status"]] as const) optText(r, f, label);
      oneOf(r, "cancelPhase", L.cancelPhase, "cancel phase", true), oneOf(r, "openClosed", L.openClosed, "open or closed"), number(r, "sortOrder", "sort order", { int: true }), statusOk(r);
      // A native step name is frozen (relabel the business label instead): Kissflow keys the step on it.
      const before = w.stageMap.find((x) => x.id === r.id);
      if (before !== undefined && before.nativeStepName !== r.nativeStepName) invalid(`The native step name of ${r.stageCode} is fixed; change its business label instead.`);
    }
  },
  taxClasses: {
    label: "tax class", prefix: "tx-", name: (r) => `${r.name} (${r.country} ${r.classCode})`, ...status,
    check: (r) => {
      text(r, "classCode", "class code"), text(r, "name", "class name"), country(r, "country", "country"), oneOf(r, "kind", L.taxKind, "tax kind"), number(r, "ratePct", "rate %", { min: 0, max: 100 });
      if (r.kind !== "standard" && r.ratePct !== 0) invalid("Only a standard-rate class has a rate above 0%.");
      text(r, "taxCode", "tax code"), statusOk(r);
    }
  },
  glAccounts: {
    label: "GL account", prefix: "gl-", name: (r) => `${r.name} (${r.account})`, ...status,
    check: (r) => {
      oneOf(r, "component", L.glComponent, "posting component"), text(r, "name", "account name"), text(r, "account", "account number"), text(r, "documentType", "document type");
      text(r, "postingKey", "posting key"), text(r, "taxCode", "tax code"), statusOk(r);
    }
  },
  postingRules: {
    label: "posting rule", prefix: "prl-", name: (r) => `${L.postingRuleKind[r.kind as keyof typeof L.postingRuleKind] ?? r.kind} ${r.id ?? ""}`.trim(), ...status,
    check: (r) => {
      oneOf(r, "kind", L.postingRuleKind, "rule kind"), oneOf(r, "principalOrigin", L.principalOrigin, "principal origin", true), oneOf(r, "postingClass", L.postingClass, "posting class", true);
      oneOf(r, "fundCheck", L.fundCheck, "fund check", true), country(r, "entityCountry", "entity country", true), country(r, "customerCountry", "customer country", true);
      oneOf(r, "method", L.recoveryMethod, "recovery method", true);
      for (const [f, label] of [["documentType", "document type"], ["postingKey", "posting key"], ["taxCode", "tax code"]] as const) optText(r, f, label);
      for (const f of ["debitNoteRequired", "taxCalculated"]) if (r[f] !== null && typeof r[f] !== "boolean") invalid(`The ${f === "taxCalculated" ? "tax calculated" : "debit note required"} switch must be yes, no or blank.`);
      if (r.kind === "recovery" && (r.principalOrigin === null || r.postingClass === null || r.fundCheck === null || r.method === null)) invalid("A recovery rule needs the principal origin, posting class, fund check and method.");
      if (r.kind === "principal_tax" && (r.entityCountry === null || r.taxCode === null)) invalid("A principal tax rule needs the entity country and a tax code.");
      if (r.kind === "customer_document" && (r.customerCountry === null || r.documentType === null)) invalid("A customer document rule needs the customer country and a document type.");
      statusOk(r), text(r, "notes", "notes", false);
    }
  },
  principalMargins: {
    label: "principal margin", prefix: "pm-", name: (r) => r.id ?? "new margin", ...status,
    check: (r) => {
      text(r, "principalId", "principal"), oneOf(r, "activityClass", L.activityClass, "activity class", true), idOrNull(r, "activityTypeId", "activity type");
      if ((r.activityClass === null) === (r.activityTypeId === null)) invalid("A margin applies to an activity class or to one activity type, not both and not neither.");
      number(r, "marginPct", "margin %", { min: 0, max: 100 }), statusOk(r);
    }
  },
  disputeRoutes: {
    label: "dispute route", prefix: "drt-", name: (r) => r.label, ...activeFlag,
    check: (r, w) => {
      oneOf(r, "reason", L.disputeReason, "reason"), text(r, "label", "route name"), oneOf(r, "category", L.disputeCategory, "category"), oneOf(r, "counterparty", L.counterparty, "counterparty");
      oneOf(r, "routeTo", L.routeTo, "route target"), flag(r, "requiresExtraApproval", "extra approval switch"), number(r, "slaDays", "SLA", { int: true, min: 1 }), flag(r, "active", "active switch");
      uniqueIn(w, "disputeRoutes", r, "reason", "reason");
    }
  }
};

/** The keys a config row must carry exactly: the seed's own shape (a stray or a missing field is refused). */
function shapeOf(w: World, collection: EditableConfigKey): string[] | null {
  const sample = (w[collection] as Row[])[0];
  return sample === undefined ? null : Object.keys(sample).sort();
}

// ── policy values (design v2 §3.6) ──────────────────────────────────────────────────────────────────────────────
const POSITION_KEYS = keysOf(L.position);
const POLICY_CHOICES: Partial<Record<PolicyKey, readonly unknown[]>> = {
  "routing.preset": keysOf(L.preset),
  "envelope.gate": ["advisory", "blocking", "off"],
  "routing.noMatch": ["block", "fallback", "skip"],
  "routing.fallbackPosition": POSITION_KEYS,
  "routing.sod": ["next_candidate", "off"],
  "finance.assignment": ["role_queue_preferred", "role_queue"],
  "agreement.principalApproval": keysOf(L.principalMode),
  "erp.postingDelay": ["next_catch_up", "immediate"],
  "erp.statusConvention.activity": ["pending", "last_approved"],
  "erp.statusConvention.agreement": ["pending", "last_approved"],
  "cancel.duringCampaignLevel": APPROVAL_LEVELS,
  "cancel.approverLevel": APPROVAL_LEVELS
};
const POLICY_LIST_ITEMS: Partial<Record<PolicyKey, readonly unknown[]>> = {
  "deduction.claimerPositions": POSITION_KEYS,
  "retro.approvalLevels": APPROVAL_LEVELS,
  "routing.escalationFallback": ["next_level", "fallback_position", "admin"]
};

function checkPolicyValue(key: PolicyKey, value: unknown, label: string): void {
  const def = CONFIG_POLICY_DEFAULTS[key];
  const choices = POLICY_CHOICES[key], items = POLICY_LIST_ITEMS[key];
  if (choices !== undefined) {
    if (!choices.includes(value)) invalid(`${label} must be one of: ${choices.join(", ")}.`);
  } else if (items !== undefined) {
    if (!Array.isArray(value) || value.length === 0 || value.some((x) => !items.includes(x)) || new Set(value).size !== value.length) invalid(`${label} must list one or more distinct items of: ${items.join(", ")}.`);
  } else if (typeof def === "boolean") {
    if (typeof value !== "boolean") invalid(`${label} is a yes or no switch.`);
  } else if (typeof def === "number") {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) invalid(`${label} must be a number of zero or more.`);
    if (/Days$|Pct$/.test(key) && !Number.isInteger(value)) invalid(`${label} must be a whole number.`);
  }
}

// ── the writes ──────────────────────────────────────────────────────────────────────────────────────────────────
export function configWrites(s: WriteStore): Pick<ConfigApi, "save" | "retire" | "restore" | "setPolicy" | "logNotifications"> {
  const kind = (c: keyof typeof CONFIG_RECORD_KIND) => CONFIG_RECORD_KIND[c];
  return {
    save: async <K extends EditableConfigKey>(collection: K, input: ConfigRowInput<K>, by: { byPersonId: string; note?: string | null }) =>
      s.write([collection], (w) => {
        const spec = SPECS[collection];
        if (input === null || typeof input !== "object") invalid(`A ${spec.label} must be a record.`);
        const rows = w[collection] as Row[];
        const row: Row = structuredClone(input) as Row;
        const existing = typeof row.id === "string" ? rows.find((x) => x.id === row.id) : undefined;
        if (row.id !== undefined && existing === undefined) must(undefined, `The ${spec.label} ${String(row.id)}`);
        const key = spec.key;
        if (existing === undefined) {
          if (key !== undefined && (row[key.field] === undefined || row[key.field] === "") && key.next !== undefined) row[key.field] = key.next(w);
          if (key?.id !== undefined) {
            text(row, key.field, key.label);
            row.id = key.id(String(row[key.field]).trim());
            if (rows.some((x) => x.id === row.id)) invalid(`Another row already uses the ${key.label} ${row[key.field]}.`);
          } else row.id = nextNumber(rows.map((x) => x.id), spec.prefix, 3);
        } else if (key !== undefined && row[key.field] !== existing[key.field]) invalid(`The ${key.label} of ${existing[key.field]} cannot change; retire the row and add a new one.`);
        const shape = shapeOf(w, collection);
        if (shape !== null) {
          const got = Object.keys(row).sort();
          const missing = shape.filter((f) => !got.includes(f)), extra = got.filter((f) => !shape.includes(f));
          if (missing.length > 0 || extra.length > 0) invalid(`The ${spec.label} has ${missing.length > 0 ? `no ${missing.join(", ")}` : ""}${missing.length > 0 && extra.length > 0 ? " and " : ""}${extra.length > 0 ? `unknown ${extra.join(", ")}` : ""}.`);
        }
        spec.check(row, w);
        if (existing === undefined) rows.push(row);
        else rows[rows.indexOf(existing)] = row;
        const verb = existing === undefined ? "created" : "updated";
        log(w, s.nowIso(), human(by.byPersonId), `${kind(collection)}.${verb}`, { kind: kind(collection), id: row.id }, `${existing === undefined ? "Added" : "Updated"} ${spec.label} ${spec.name(row)}`, by.note ?? null);
        return copyOf(row) as ConfigRow<K>;
      }),

    retire: async <K extends RetirableConfigKey>(collection: K, id: string, by: { byPersonId: string; note: string }) =>
      s.write([collection], (w) => {
        const spec = SPECS[collection];
        const row = must((w[collection] as Row[]).find((x) => x.id === id), `The ${spec.label} ${id}`);
        if (typeof by.note !== "string" || by.note.trim() === "") invalid("Say why the row is retired: the note stays on the activity log.");
        if (spec.retired(row)) refuse(`The ${spec.label} ${spec.name(row)} is already ${collection === "delegations" ? "cancelled" : "retired"}.`);
        spec.retire(row, s.nowIso());
        log(w, s.nowIso(), human(by.byPersonId), `${kind(collection)}.retired`, { kind: kind(collection), id }, `${collection === "delegations" ? "Cancelled" : "Retired"} ${spec.label} ${spec.name(row)}`, by.note.trim());
        return copyOf(row) as ConfigRow<K>;
      }),

    restore: async <K extends RetirableConfigKey>(collection: K, id: string, by: { byPersonId: string; note?: string | null }) =>
      s.write([collection], (w) => {
        const spec = SPECS[collection];
        const row = must((w[collection] as Row[]).find((x) => x.id === id), `The ${spec.label} ${id}`);
        if (spec.restore === undefined) refuse(`A cancelled ${spec.label} stays cancelled; add a new one instead.`);
        if (configRowActive(collection, row as ConfigRow<K>)) refuse(`The ${spec.label} ${spec.name(row)} is not retired.`);
        spec.restore(row);
        log(w, s.nowIso(), human(by.byPersonId), `${kind(collection)}.restored`, { kind: kind(collection), id }, `Brought back ${spec.label} ${spec.name(row)}`, by.note ?? null);
        return copyOf(row) as ConfigRow<K>;
      }),

    setPolicy: async <P extends PolicyKey>(key: P, value: PolicyValues[P], by: { byPersonId: string; note?: string | null }) =>
      s.write(["policySettings"], (w) => {
        const row = must(w.policySettings.find((x) => x.key === key), `The policy key ${key}`);
        if (row.locked || LOCKED_POLICY_KEYS.has(key)) refuse(`${row.label} is fixed for this proof of concept and cannot be changed.`);
        checkPolicyValue(key, value, row.label);
        const set = (r: PolicySetting, v: unknown) => (r.value = structuredClone(v) as PolicySetting["value"]);
        set(row, value);
        let summary = `Set ${row.label} to ${Array.isArray(value) ? value.join(", ") : String(value)}`;
        // A preset switch writes the preset's controls too (design v2 §3.2): one write, one activity entry.
        if (key === "routing.preset") {
          const controls = APPROVAL_PRESETS[value as keyof typeof APPROVAL_PRESETS].controls;
          for (const [k, v] of [["routing.noMatch", controls.noMatch], ["routing.sod", controls.sod]] as const) {
            const r = w.policySettings.find((x) => x.key === k);
            if (r !== undefined) set(r, v);
          }
          summary = `Switched the approval preset to ${L.preset[value as keyof typeof L.preset]} (no match: ${controls.noMatch}; segregation of duties: ${controls.sod.replace("_", " ")})`;
        }
        log(w, s.nowIso(), human(by.byPersonId), "policySetting.updated", { kind: "policySetting", id: row.id }, summary, by.note ?? null);
        return copyOf(row);
      }),

    logNotifications: async (entries: Array<Omit<NotificationLogEntry, "id">>, by: Actor) =>
      s.write(["notificationLog"], (w) => {
        if (!Array.isArray(entries) || entries.length === 0) invalid("There are no notices to log.");
        const out: NotificationLogEntry[] = [];
        for (const e of entries) {
          const r = e as unknown as Row;
          oneOf(r, "event", L.notificationEvent, "event"), oneOf(r, "channel", L.notificationChannel, "channel"), oneOf(r, "status", L.notificationStatus, "delivery status");
          text(r, "subject", "subject"), text(r, "body", "text", false), text(r, "recipientLabel", "recipient", false), iso(r, "at", "time sent");
          if (r.record === null || typeof r.record !== "object" || typeof r.record.flow !== "string" || typeof r.record.id !== "string" || r.record.id === "") invalid("Each notice names the record it concerns.");
          const entry: NotificationLogEntry = { ...structuredClone(e), id: nextNumber(w.notificationLog.map((x) => x.id), "NL-") };
          w.notificationLog.push(entry);
          out.push(entry);
        }
        const first = out[0] as NotificationLogEntry;
        log(w, s.nowIso(), by, "notification.logged", { kind: "notification", id: first.id }, out.length === 1 ? `Logged a notice: ${first.subject}` : `Logged ${out.length} notices: ${first.subject}`);
        return copyOf(out);
      })
  };
}
