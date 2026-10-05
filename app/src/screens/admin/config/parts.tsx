// Shared pieces of Admin › Configuration and Admin › Masters: the row dialog built from a field list, the retire
// dialog (a reason is required: it stays on the activity log), row actions, issue lists, CSV export and the one write
// hook every editor uses. Every write goes through the Services contract (and so through writer.ts on Kissflow data).
import { useId, useMemo, useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, ChevronDown, Download, Pencil, Save } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import type { ConfigIssue } from "@/domain/engines";
import type { ConfigRow } from "@/domain/types";
import { cn } from "@/lib/cn";
import type { ConfigRowInput, EditableConfigKey, EditableMasterKey, MasterPatches, Services } from "@/services/contracts";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { SavedNote } from "../../shared/SavedNote";
import { useWrite } from "../../shared/useWrite";
import type { PolicyChange } from "../config.logic";
import type { FieldSection } from "../configFields";
import { fromDraft, toDraft, type Draft, type DraftValue, type FieldDef } from "../configForm.logic";

export const ADMIN = ROLE_PERSON.admin;

/**
 * Neutral marker on the controls that routing reads (rebase T2.4): trade activities route on these rules at submit and
 * every approval re-verifies against them, so a change here applies to the next submit (routing is frozen at submit).
 */
export const ROUTING_NOTE = "Trade activities route on these rules at submit; each approval re-checks the routing of record. A change applies to the next submit.";
export function RoutingChip() {
  return (
    <span title={ROUTING_NOTE}>
      <StatusChip>Applies at the next submit</StatusChip>
    </span>
  );
}
export const fieldClass = "h-11 w-full min-w-0 rounded-control border bg-bg px-2.5 text-sm sm:h-9";

// ── the one write hook ──────────────────────────────────────────────────────────────────────────────────────────
/* eslint-disable @typescript-eslint/no-explicit-any */
export type ConfigOp =
  | { op: "save"; collection: EditableConfigKey; row: ConfigRowInput<any>; note?: string | null }
  | { op: "saveMany"; collection: EditableConfigKey; rows: Array<ConfigRowInput<any>>; note?: string | null }
  | { op: "retire"; collection: EditableConfigKey; id: string; note: string }
  | { op: "restore"; collection: EditableConfigKey; id: string; note?: string | null }
  | { op: "policies"; changes: PolicyChange[]; note?: string | null }
  | { op: "preset"; value: ConfigRow<"policySettings">["value"]; note?: string | null }
  | { op: "master"; collection: EditableMasterKey; id: string; patch: MasterPatches[EditableMasterKey]; note?: string | null };

/** Runs one editor action. Several rows or keys are written one after another (each its own write and activity entry). */
async function runOp(s: Services, op: ConfigOp): Promise<number> {
  const by = (note?: string | null) => ({ byPersonId: ADMIN, note: note ?? null });
  switch (op.op) {
    case "save":
      await s.config.save(op.collection, op.row, by(op.note));
      return 1;
    case "saveMany":
      for (const row of op.rows) await s.config.save(op.collection, row, by(op.note));
      return op.rows.length;
    case "retire":
      await s.config.retire(op.collection, op.id, { byPersonId: ADMIN, note: op.note });
      return 1;
    case "restore":
      await s.config.restore(op.collection, op.id, by(op.note));
      return 1;
    case "policies":
      for (const c of op.changes) await s.config.setPolicy(c.key, c.value as never, by(op.note));
      return op.changes.length;
    case "preset":
      await s.config.setPolicy("routing.preset", op.value as never, by(op.note));
      return 1;
    case "master":
      await s.masters.update(op.collection, op.id, op.patch as never, by(op.note));
      return 1;
  }
}

export function useConfigWrite() {
  return useWrite(runOp);
}
export type ConfigWrite = ReturnType<typeof useConfigWrite>;

// ── field inputs ────────────────────────────────────────────────────────────────────────────────────────────────
function Switch({ id, on, onChange, label, describedBy, disabled }: { id: string; on: boolean; onChange: (v: boolean) => void; label: string; describedBy?: string; disabled?: boolean }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn("inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition-colors disabled:opacity-50", on ? "border-primary bg-primary" : "border-border bg-surface")}
    >
      <span className={cn("size-5 rounded-full bg-bg shadow-sm transition-transform", on ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0")} />
    </button>
  );
}

export function FieldInput({ f, value, error, onChange }: { f: FieldDef; value: DraftValue; error?: string; onChange: (v: DraftValue) => void }) {
  const id = useId();
  const helpId = `${id}-help`;
  const help = error ?? f.help;
  const invalid = error !== undefined;
  const helpLine = help === undefined ? null : (
    <p id={helpId} className={cn("text-xs", invalid ? "text-critical-ink" : "text-muted")}>
      {help}
    </p>
  );
  const border = invalid ? "border-critical" : "border-border";
  if (f.kind === "multi") {
    const picked = Array.isArray(value) ? value : [];
    return (
      <fieldset className="min-w-0 space-y-1.5 sm:col-span-2" aria-describedby={help === undefined ? undefined : helpId}>
        <legend className="text-sm font-medium">{f.label}</legend>
        <div className="flex flex-wrap gap-1.5">
          {f.options.map((o) => {
            const on = picked.includes(o.value);
            return (
              <label key={o.value} className={cn("inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-control border px-2 text-sm", on ? "border-primary/40 bg-primary-soft" : "border-border bg-bg")}>
                <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={on} onChange={() => onChange(on ? picked.filter((x) => x !== o.value) : [...picked, o.value])} />
                {o.label}
              </label>
            );
          })}
        </div>
        {helpLine}
      </fieldset>
    );
  }
  if (f.kind === "bool") {
    const on = value === true;
    return (
      <div className="min-w-0 space-y-1">
        <span className="block text-sm font-medium" id={`${id}-label`}>
          {f.label}
        </span>
        <div className="flex min-h-9 items-center gap-2">
          <Switch id={id} on={on} onChange={onChange} label={f.label} describedBy={help === undefined ? undefined : helpId} />
          <span className="text-sm text-muted">{on ? (f.on ?? "On") : (f.off ?? "Off")}</span>
        </div>
        {helpLine}
      </div>
    );
  }
  const common = { id, "aria-invalid": invalid || undefined, "aria-describedby": help === undefined ? undefined : helpId };
  let control: ReactNode;
  const text = typeof value === "string" ? value : "";
  if (f.readOnly === true) {
    const shown = f.kind === "select" ? (f.options.find((o) => o.value === text)?.label ?? text) : text;
    control = <input {...common} readOnly value={shown} placeholder="—" className={cn(fieldClass, border, "bg-surface text-muted", f.kind === "text" && f.mono === true && "font-mono text-xs")} />;
  } else if (f.kind === "select") {
    control = (
      <select {...common} value={text} onChange={(e) => onChange(e.target.value)} className={cn(fieldClass, border)}>
        {(f.nullable === true || !f.options.some((o) => o.value === text)) && <option value="">{f.nullable === true ? (f.blank ?? "None") : "Choose…"}</option>}
        {f.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else if (f.kind === "date") {
    control = <input {...common} type="date" value={text} onChange={(e) => onChange(e.target.value)} className={cn(fieldClass, border, "tabular-nums")} />;
  } else if (f.kind === "number") {
    control = (
      <div className="flex items-center gap-1.5">
        {f.unit === "AED" && <span className="text-sm text-muted">AED</span>}
        <input {...common} inputMode="decimal" value={text} onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ""))} className={cn(fieldClass, border, "tabular-nums")} />
        {f.unit !== undefined && f.unit !== "AED" && <span className="text-sm text-muted">{f.unit}</span>}
      </div>
    );
  } else if (f.multiline === true) {
    control = <textarea {...common} rows={3} lang={f.lang} dir={f.dir} value={text} onChange={(e) => onChange(e.target.value)} className={cn(fieldClass, border, "h-auto py-1.5 sm:h-auto")} />;
  } else {
    control = <input {...common} lang={f.lang} dir={f.dir} value={text} onChange={(e) => onChange(e.target.value)} className={cn(fieldClass, border, f.mono === true && "font-mono text-xs")} />;
  }
  return (
    <div className={cn("min-w-0 space-y-1", f.kind === "text" && f.multiline === true && "sm:col-span-2")}>
      <label htmlFor={id} className="block text-sm font-medium">
        {f.label}
      </label>
      {control}
      {helpLine}
    </div>
  );
}

// ── issues ──────────────────────────────────────────────────────────────────────────────────────────────────────
const ISSUE_TONE: Record<ConfigIssue["level"], Tone> = { error: "critical", warning: "attention", info: "neutral" };
const ISSUE_LABEL: Record<ConfigIssue["level"], string> = { error: "Error", warning: "Warning", info: "Note" };

/** Validation findings (static text, never role="alert": they describe the data, not a failed action). */
export function IssueList({ issues, label, empty }: { issues: readonly ConfigIssue[]; label: string; empty?: string }) {
  if (issues.length === 0) return empty === undefined ? null : <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul aria-label={label} className="space-y-1.5">
      {issues.map((i, n) => (
        <li key={`${i.code}-${i.rowId ?? "x"}-${n}`} className="flex flex-wrap items-start gap-2 text-sm">
          <StatusChip tone={ISSUE_TONE[i.level]}>{ISSUE_LABEL[i.level]}</StatusChip>
          <span className="min-w-0 flex-1">{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

// ── the row dialog ──────────────────────────────────────────────────────────────────────────────────────────────
export interface RowDialogProps<T extends Record<string, any>> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  sections: FieldSection[];
  row: T;
  /** Live checks on the row the form describes (shown under the form; errors block the save). */
  check?: (row: T) => readonly ConfigIssue[];
  onSave: (row: T) => Promise<unknown>;
  pending: boolean;
  error: unknown;
  saveLabel?: string;
  wide?: boolean;
  /** Extra content under the fields (e.g. the note on why). */
  footerNote?: ReactNode;
}

export function RowDialog<T extends Record<string, any>>(p: RowDialogProps<T>) {
  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange} title={p.title} description={p.description} wide={p.wide}>
      {p.open && <RowForm {...p} />}
    </Dialog>
  );
}

function RowForm<T extends Record<string, any>>({ sections, row, check, onSave, pending, error, saveLabel, onOpenChange, title }: RowDialogProps<T>) {
  const formId = useId();
  const fields = useMemo(() => sections.flatMap((s) => s.fields), [sections]);
  const [draft, setDraft] = useState<Draft>(() => toDraft(row, fields));
  const [tried, setTried] = useState(false);
  const parsed = fromDraft(row, draft, fields);
  const issues = check === undefined || Object.keys(parsed.errors).length > 0 ? [] : check(parsed.row);
  const blocking = issues.some((i) => i.level === "error");
  const errors = tried ? parsed.errors : {};
  const sectionBody = (s: FieldSection) => (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {s.fields.map((f) => (
        <FieldInput key={f.path} f={f} value={draft[f.path] ?? ""} error={errors[f.path]} onChange={(v) => setDraft((d) => ({ ...d, [f.path]: v }))} />
      ))}
    </div>
  );
  return (
    <form
      id={formId}
      aria-label={title}
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.keys(parsed.errors).length > 0 || blocking) return;
        void onSave(parsed.row)
          .then(() => onOpenChange(false))
          .catch(() => undefined);
      }}
    >
      {sections.map((s, i) =>
        s.advanced === true ? (
          <details key={s.title ?? i} className="group rounded-panel border border-border">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold">
              {s.title ?? "Advanced"}
              <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="border-t border-border p-3">{sectionBody(s)}</div>
          </details>
        ) : (
          <section key={s.title ?? i} aria-label={s.title} className="space-y-2">
            {s.title !== undefined && <h3 className="text-sm font-semibold text-muted">{s.title}</h3>}
            {sectionBody(s)}
          </section>
        )
      )}
      {issues.length > 0 && (
        <section aria-label="Checks on this row" className="rounded-panel border border-border bg-surface p-3">
          <h3 className="mb-2 text-sm font-semibold">Checks on this row</h3>
          <IssueList issues={issues} label="Checks on this row" />
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Button type="submit" variant="primary" icon={<Save />} loading={pending} disabled={blocking}>
          {saveLabel ?? "Save"}
        </Button>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        {blocking && <span className="text-sm text-critical-ink">Fix the errors above to save.</span>}
        <SavedNote saved={null} error={error} />
      </div>
    </form>
  );
}

// ── retire (never delete) ─────────────────────────────────────────────────────────────────────────────────────────
export function RetireDialog({
  open, onOpenChange, name, verb = "Retire", onRetire, pending, error, description = "Nothing is deleted: the row stays for history, the engines ignore it, and it can be brought back."
}: { open: boolean; onOpenChange: (o: boolean) => void; name: string; verb?: string; onRetire: (note: string) => Promise<unknown>; pending: boolean; error: unknown; description?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`${verb} ${name}?`} description={description}>
      {open && <RetireForm name={name} verb={verb} onRetire={onRetire} pending={pending} error={error} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function RetireForm({ name, verb, onRetire, pending, error, onDone }: { name: string; verb: string; onRetire: (note: string) => Promise<unknown>; pending: boolean; error: unknown; onDone: () => void }) {
  const id = useId();
  const [note, setNote] = useState("");
  return (
    <form
      aria-label={`${verb} ${name}`}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (note.trim() === "") return;
        void onRetire(note.trim())
          .then(onDone)
          .catch(() => undefined);
      }}
    >
      <div className="space-y-1">
        <label htmlFor={id} className="block text-sm font-medium">
          Why?
        </label>
        <textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={`${id}-help`} className={cn(fieldClass, "h-auto border-border py-1.5 sm:h-auto")} />
        <p id={`${id}-help`} className="text-xs text-muted">
          Required. The reason stays on the activity log.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="danger" icon={<Archive />} loading={pending} disabled={note.trim() === ""}>
          {verb}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Keep it
        </Button>
        <SavedNote saved={null} error={error} />
      </div>
    </form>
  );
}

// ── small parts ────────────────────────────────────────────────────────────────────────────────────────────────
export function RowActions({ name, retired, onEdit, onRetire, onRestore, retireLabel = "Retire", restoreLabel = "Bring back", canRestore = true, canEdit = true }: {
  name: string; retired: boolean; onEdit?: () => void; onRetire?: () => void; onRestore?: () => void; retireLabel?: string; restoreLabel?: string; canRestore?: boolean; canEdit?: boolean;
}) {
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {onEdit !== undefined && canEdit && !retired && (
        <Button size="sm" variant="ghost" icon={<Pencil />} onClick={onEdit} aria-label={`Edit ${name}`}>
          Edit
        </Button>
      )}
      {!retired && onRetire !== undefined && (
        <Button size="sm" variant="ghost" icon={<Archive />} onClick={onRetire} aria-label={`${retireLabel} ${name}`}>
          {retireLabel}
        </Button>
      )}
      {retired && canRestore && onRestore !== undefined && (
        <Button size="sm" variant="ghost" icon={<ArchiveRestore />} onClick={onRestore} aria-label={`${restoreLabel} ${name}`}>
          {restoreLabel}
        </Button>
      )}
    </span>
  );
}

export function StatusCell({ active, label }: { active: boolean; label?: string }) {
  return <StatusChip tone={active ? "proof" : "neutral"}>{label ?? (active ? "Active" : "Retired")}</StatusChip>;
}

/** "Show retired (n)": retired rows stay listed for history, hidden by default. */
export function RetiredToggle({ count, shown, onChange, label = "Show retired" }: { count: number; shown: boolean; onChange: (v: boolean) => void; label?: string }) {
  if (count === 0) return null;
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-muted">
      <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={shown} onChange={(e) => onChange(e.target.checked)} />
      {label} ({count})
    </label>
  );
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([`﻿${text}`], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ExportButton({ filename, csv, label = "Export CSV" }: { filename: string; csv: () => string; label?: string }) {
  return (
    <Button size="sm" icon={<Download />} onClick={() => downloadText(filename, csv())}>
      {label}
    </Button>
  );
}

/** The editor state of one table: which row is open, which one is being retired. */
export function useRowEditor<T>() {
  const [editing, setEditing] = useState<{ row: T; isNew: boolean } | null>(null);
  const [retiring, setRetiring] = useState<{ id: string; name: string } | null>(null);
  return { editing, setEditing, retiring, setRetiring };
}
