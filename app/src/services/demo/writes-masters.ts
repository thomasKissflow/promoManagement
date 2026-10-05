// Writes for Admin › Masters (rebase T1.4, design v2 §5 "Masters are editable"): the configuration-facing fields of a
// principal, a customer account (PG Retail Partner) or a person. Names, codes and contacts stay as seeded. Every value
// is checked against its list before anything is stored (Kissflow clears an off-list Select value silently, P9), and
// each write appends one activity entry (BR14). Nothing is deleted: a person who leaves is marked Left.
import { CONFIG_LABELS, type Person, type RecordKind, type World } from "@/domain/types";
import { MASTER_EDITABLE_FIELDS, type EditableMasterKey, type MasterPatches, type MasterRecord, type MastersApi } from "../contracts";
import { copyOf, human, invalid, log, must, refuse } from "./support";
import type { WriteStore } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const L = CONFIG_LABELS;

const KIND: Record<EditableMasterKey, RecordKind> = { principals: "principal", retailPartners: "retailPartner", people: "person" };
const NOUN: Record<EditableMasterKey, string> = { principals: "principal", retailPartners: "customer account", people: "person" };

const TIER = { strategic: "Strategic", key: "Key", standard: "Standard" } as const;
const CADENCE = { per_activity: "Per activity", monthly: "Monthly", both: "Both" } as const;

function oneOf(v: unknown, labels: Record<string, string>, label: string, nullable = false): void {
  if (nullable && v === null) return;
  if (typeof v !== "string" || !Object.keys(labels).includes(v)) invalid(`The ${label} must be one of: ${Object.values(labels).join(", ")}.`);
}
function flag(v: unknown, label: string): void {
  if (typeof v !== "boolean") invalid(`The ${label} must be yes or no.`);
}
function code(v: unknown, label: string, nullable: boolean): void {
  if (nullable && v === null) return;
  if (typeof v !== "string" || v.trim() === "") invalid(`The ${label} must be text${nullable ? " or blank" : ""}.`);
}
function country(v: unknown, label: string): void {
  if (typeof v !== "string" || !/^[A-Z]{2}$/.test(v)) invalid(`The ${label} must be a two-letter country code such as AE.`);
}
function ref(w: World, collection: "legalEntities" | "salesUnits", v: unknown, label: string): void {
  if (typeof v !== "string" || !w[collection].some((x) => x.id === v && x.status === "active")) invalid(`The ${label} must be an active ${collection === "legalEntities" ? "legal entity" : "sales unit"}.`);
}

/** Each editable field's check: the value the patch would store. */
const CHECKS: { [K in EditableMasterKey]: Record<keyof MasterPatches[K], (v: unknown, w: World, r: Row) => void> } = {
  principals: {
    originCountry: (v) => country(v, "origin country"),
    workspaceAccess: (v) => flag(v, "workspace access"),
    supplierAccount: (v) => code(v, "supplier account", true),
    fundAccount: (v) => code(v, "fund account", true),
    taxApplicable: (v) => flag(v, "tax applicable switch"),
    checkpoint: (v) => oneOf(v, L.checkpoint, "agreement checkpoint"),
    claimPackCadence: (v) => oneOf(v, CADENCE, "claim pack cadence"),
    reportingExpectation: (v) => code(v, "reporting expectation", false)
  },
  retailPartners: {
    tier: (v) => oneOf(v, TIER, "account tier"),
    legalEntityId: (v, w) => ref(w, "legalEntities", v, "legal entity"),
    salesUnitId: (v, w, r) => {
      ref(w, "salesUnits", v, "sales unit");
      const unit = w.salesUnits.find((u) => u.id === v);
      if (unit !== undefined && r.legalEntityId !== undefined && unit.legalEntityId !== r.legalEntityId) invalid(`The sales unit ${unit.name} belongs to another legal entity.`);
    },
    customerGroup: (v) => oneOf(v, L.customerGroup, "customer group"),
    outletClass: (v) => oneOf(v, L.outletClass, "outlet class"),
    chainCode: (v) => code(v, "chain code", true),
    settlementAccount: (v) => code(v, "settlement account", true),
    originCountry: (v) => country(v, "customer country"),
    engagement: (v) => oneOf(v, L.engagement, "engagement mode")
  },
  people: {
    title: (v) => code(v, "job title", false),
    status: (v) => oneOf(v, L.personStatus, "status"),
    contactRole: (v) => oneOf(v, L.contactRole, "contact role", true)
  }
};

const shown = (v: unknown): string => (v === null ? "blank" : typeof v === "boolean" ? (v ? "yes" : "no") : String(v));

export function mastersWrites(s: WriteStore): Pick<MastersApi, "update"> {
  return {
    update: async <K extends EditableMasterKey>(collection: K, id: string, patch: MasterPatches[K], by: { byPersonId: string; note?: string | null }) =>
      s.write([collection], (w) => {
        const noun = NOUN[collection];
        const rows = w[collection] as Row[];
        const row = must(rows.find((x) => x.id === id), `The ${noun} ${id}`);
        if (patch === null || typeof patch !== "object") invalid(`A ${noun} change must be a record.`);
        const allowed = MASTER_EDITABLE_FIELDS[collection] as readonly string[];
        const fields = Object.keys(patch);
        const stray = fields.filter((f) => !allowed.includes(f));
        if (stray.length > 0) invalid(`Only these ${noun} fields can change here: ${allowed.join(", ")} (not ${stray.join(", ")}).`);
        const next: Row = { ...row, ...structuredClone(patch) };
        const changed = fields.filter((f) => JSON.stringify(row[f] ?? null) !== JSON.stringify(next[f] ?? null));
        if (changed.length === 0) refuse(`Nothing changes on ${row.name}.`);
        const checks = CHECKS[collection] as Record<string, (v: unknown, w: World, r: Row) => void>;
        for (const f of changed) checks[f](next[f], w, next);
        if (collection === "people" && next.contactRole !== undefined && next.contactRole !== null && (next as Person).orgKind === "distributor") invalid("A contact role is for principal and retail partner contacts only.");
        rows[rows.indexOf(row)] = next;
        const what = changed.map((f) => `${f} ${shown(next[f])}`).join(", ");
        log(w, s.nowIso(), human(by.byPersonId), `${KIND[collection]}.updated`, { kind: KIND[collection], id }, `Updated ${noun} ${row.name}: ${what}`, by.note ?? null);
        return copyOf(next) as MasterRecord<K>;
      })
  };
}
