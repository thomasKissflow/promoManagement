// The row editor behind Admin › Configuration and Admin › Masters: a field list describes a row, a draft holds what the
// person typed (strings, switches and lists, never half-parsed numbers), and fromDraft turns the draft back into the
// row the services validate. Field paths may step into arrays ("levelModes.0"). Pure, so every conversion is tested.
import { dubaiDayStart } from "@/lib/time";

export interface FieldOption {
  value: string;
  label: string;
  /** The stored value when it is not the option's string (levels are numbers). */
  raw?: unknown;
}

interface Base {
  path: string;
  label: string;
  help?: string;
  /** Shown, never edited (a business key fixed once the row exists). */
  readOnly?: boolean;
}

export type FieldDef =
  | (Base & { kind: "text"; required?: boolean; nullable?: boolean; mono?: boolean; multiline?: boolean; lang?: string; dir?: "ltr" | "rtl"; upper?: boolean; pattern?: { re: RegExp; message: string } })
  | (Base & { kind: "number"; nullable?: boolean; min?: number; max?: number; int?: boolean; unit?: string })
  | (Base & { kind: "select"; options: FieldOption[]; nullable?: boolean; blank?: string })
  | (Base & { kind: "bool"; on?: string; off?: string })
  | (Base & { kind: "date"; nullable?: boolean })
  /** `ordered`: the list keeps the order it was picked in (recipients); otherwise the options' own order. */
  | (Base & { kind: "multi"; options: FieldOption[]; min?: number; ordered?: boolean });

export type DraftValue = string | boolean | string[];
export type Draft = Record<string, DraftValue>;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export function getPath(row: Row, path: string): unknown {
  return path.split(".").reduce<unknown>((v, k) => (v === null || v === undefined ? undefined : (v as Row)[k]), row);
}

/** A copy of the row with the value at the path replaced (arrays and objects on the way are copied, never shared). */
export function setPath<T extends Row>(row: T, path: string, value: unknown): T {
  const [head, ...rest] = path.split(".");
  const copy: Row = Array.isArray(row) ? [...row] : { ...row };
  copy[head] = rest.length === 0 ? value : setPath((row[head] ?? {}) as Row, rest.join("."), value);
  return copy as T;
}

/** Raw option values may be objects (a notification recipient): compare them by content. */
const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === "object" && a !== null && JSON.stringify(a) === JSON.stringify(b));
const optionValue = (f: { options: FieldOption[] }, v: unknown): string => {
  const o = f.options.find((x) => (x.raw !== undefined ? same(x.raw, v) : x.value === v));
  return o?.value ?? (v === null || v === undefined ? "" : String(v));
};
const optionRaw = (o: FieldOption): unknown => (o.raw !== undefined ? o.raw : o.value);

/** What the inputs show for a row. */
export function toDraft(row: Row, fields: readonly FieldDef[]): Draft {
  const d: Draft = {};
  for (const f of fields) {
    const v = getPath(row, f.path);
    if (f.kind === "bool") d[f.path] = v === true;
    else if (f.kind === "multi") d[f.path] = Array.isArray(v) ? v.map((x) => optionValue(f, x)) : [];
    else if (f.kind === "select") d[f.path] = optionValue(f, v);
    else if (f.kind === "date") d[f.path] = typeof v === "string" ? v.slice(0, 10) : "";
    else d[f.path] = v === null || v === undefined ? "" : String(v);
  }
  return d;
}

export interface FromDraft<T> {
  row: T;
  errors: Record<string, string>;
}

/** Parses a typed number the way people write money and percentages ("1,250,000", "12.5"). */
export function parseNumber(s: string): number | null {
  const t = s.replace(/,/g, "").trim();
  if (t === "" || !/^-?\d*\.?\d+$/.test(t)) return null;
  return Number(t);
}

/** The row the draft describes, on top of the row it was opened from, with an error per field that does not parse. */
export function fromDraft<T extends Row>(base: T, draft: Draft, fields: readonly FieldDef[]): FromDraft<T> {
  let row = base;
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.readOnly === true) continue;
    const d = draft[f.path];
    const fail = (m: string) => (errors[f.path] = m);
    switch (f.kind) {
      case "text": {
        const raw = typeof d === "string" ? d.trim() : "";
        const s = f.upper === true ? raw.toUpperCase() : raw;
        if (s === "") {
          if (f.nullable === true) row = setPath(row, f.path, null);
          else if (f.required === true) fail(`Enter the ${f.label.toLowerCase()}.`);
          else row = setPath(row, f.path, "");
        } else if (f.pattern !== undefined && !f.pattern.re.test(s)) fail(f.pattern.message);
        else row = setPath(row, f.path, s);
        break;
      }
      case "number": {
        const s = typeof d === "string" ? d : "";
        if (s.trim() === "") {
          if (f.nullable === true) row = setPath(row, f.path, null);
          else fail(`Enter the ${f.label.toLowerCase()}.`);
          break;
        }
        const n = parseNumber(s);
        if (n === null) fail("Enter a number, such as 1,250 or 12.5.");
        else if (f.int === true && !Number.isInteger(n)) fail("Enter a whole number.");
        else if (f.min !== undefined && n < f.min) fail(`Enter ${f.min.toLocaleString("en-US")} or more.`);
        else if (f.max !== undefined && n > f.max) fail(`Enter ${f.max.toLocaleString("en-US")} or less.`);
        else row = setPath(row, f.path, n);
        break;
      }
      case "select": {
        const s = typeof d === "string" ? d : "";
        const o = f.options.find((x) => x.value === s);
        if (o !== undefined) row = setPath(row, f.path, optionRaw(o));
        else if (s === "" && f.nullable === true) row = setPath(row, f.path, null);
        else fail(`Choose the ${f.label.toLowerCase()}.`);
        break;
      }
      case "bool":
        row = setPath(row, f.path, d === true);
        break;
      case "date": {
        const s = typeof d === "string" ? d : "";
        if (s === "") {
          if (f.nullable === true) row = setPath(row, f.path, null);
          else fail(`Choose the ${f.label.toLowerCase()}.`);
          break;
        }
        try {
          row = setPath(row, f.path, dubaiDayStart(s));
        } catch {
          fail("Choose a real calendar date.");
        }
        break;
      }
      case "multi": {
        const picked = Array.isArray(d) ? d : [];
        // Keep the options' own order, so a saved list never depends on the order of clicks (unless order matters).
        const chosen = f.ordered === true ? picked.flatMap((v) => f.options.filter((o) => o.value === v)) : f.options.filter((o) => picked.includes(o.value));
        const raws = chosen.map(optionRaw);
        if (raws.length < (f.min ?? 0)) fail(`Choose at least ${f.min}.`);
        else row = setPath(row, f.path, raws);
        break;
      }
    }
  }
  return { row, errors };
}

/** True when the draft differs from what the row shows. */
export function draftChanged(row: Row, draft: Draft, fields: readonly FieldDef[]): boolean {
  const shown = toDraft(row, fields);
  return fields.some((f) => JSON.stringify(shown[f.path]) !== JSON.stringify(draft[f.path]));
}

/** Options from a label map, e.g. CONFIG_LABELS.position. */
export function optionsOf(labels: Record<string, string>): FieldOption[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}
