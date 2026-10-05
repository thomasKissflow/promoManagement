import { useId } from "react";
import { Link } from "react-router-dom";
import { Lock, Save, Undo2 } from "lucide-react";
import { settingValue } from "@/domain/engines";
import { CONFIG_LABELS, type PolicySetting } from "@/domain/types";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { SavedNote } from "../../shared/SavedNote";
import { policyChanges, policyControl, policyGroups, policyInput, policyValueText, type HubSlice, type PolicyDraft, type PolicyDraftValue } from "../config.logic";
import { fieldClass, RoutingChip, useConfigWrite } from "./parts";

function Control({ s, value, error, onChange }: { s: PolicySetting; value: PolicyDraftValue; error?: string; onChange: (v: PolicyDraftValue) => void }) {
  const id = useId();
  const c = policyControl(s.key);
  const help = error ?? s.note;
  const head = (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {c.kind === "list" ? <span className="text-sm font-medium">{s.label}</span> : (
        <label htmlFor={id} className="text-sm font-medium">
          {s.label}
        </label>
      )}
      {s.assumption && <StatusChip tone="attention">Assumed default</StatusChip>}
      {s.locked && <StatusChip icon={<Lock aria-hidden />}>Fixed in code</StatusChip>}
    </div>
  );
  let control;
  if (s.locked) control = <p className="text-sm font-semibold">{policyValueText(s)}</p>;
  else if (c.kind === "bool") {
    const on = value === true;
    control = (
      <div className="flex items-center gap-2">
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={on}
          aria-describedby={`${id}-help`}
          onClick={() => onChange(!on)}
          className={cn("inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition-colors", on ? "border-primary bg-primary" : "border-border bg-surface")}
        >
          <span className={cn("size-5 rounded-full bg-bg shadow-sm transition-transform", on ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0")} />
        </button>
        <span className="text-sm text-muted">{on ? "On" : "Off"}</span>
      </div>
    );
  } else if (c.kind === "number") {
    control = (
      <div className="flex max-w-56 items-center gap-1.5">
        {s.unit === "AED" && <span className="text-sm text-muted">AED</span>}
        <input
          id={id}
          inputMode="decimal"
          value={typeof value === "string" ? value : ""}
          aria-invalid={error !== undefined || undefined}
          aria-describedby={`${id}-help`}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
          className={cn(fieldClass, error !== undefined ? "border-critical" : "border-border", "tabular-nums")}
        />
        {s.unit !== null && s.unit !== "AED" && <span className="shrink-0 text-sm text-muted">{s.unit}</span>}
      </div>
    );
  } else if (c.kind === "choice") {
    control = (
      <select id={id} value={typeof value === "string" ? value : ""} aria-describedby={`${id}-help`} onChange={(e) => onChange(e.target.value)} className={cn(fieldClass, "max-w-sm border-border")}>
        {c.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else {
    const picked = Array.isArray(value) ? value : [];
    control = (
      <div role="group" aria-label={s.label} aria-describedby={`${id}-help`} className="flex flex-wrap gap-1.5">
        {c.options.map((o) => {
          const on = picked.includes(o.value);
          return (
            <label key={o.value} className={cn("inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-control border px-2 text-sm", on ? "border-primary/40 bg-primary-soft" : "border-border bg-bg")}>
              <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={on} onChange={() => onChange(on ? picked.filter((x) => x !== o.value) : [...picked, o.value])} />
              {o.label}
            </label>
          );
        })}
      </div>
    );
  }
  return (
    <li className="grid gap-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start md:gap-6">
      <div className="min-w-0 space-y-0.5">
        {head}
        <p id={`${id}-help`} className={cn("text-xs", error !== undefined ? "text-critical-ink" : "text-muted")}>
          {help}
        </p>
      </div>
      <div className="min-w-0">{control}</div>
    </li>
  );
}

/** Policy timers and switches (design v2 §3.6) with the dirty-save pattern: edit freely, review the changes, save them together. */
export function PoliciesTab({ w, draft, setDraft }: { w: HubSlice; draft: PolicyDraft; setDraft: (d: PolicyDraft) => void }) {
  const write = useConfigWrite();
  const { changes, errors } = policyChanges(w.policySettings, draft);
  const groups = policyGroups(w.policySettings);
  const preset = settingValue(w.policySettings, "routing.preset");
  const errorCount = Object.keys(errors).length;
  if (w.policySettings.length === 0) {
    return <EmptyState title="No policy keys in this app yet" body="The timers and switches arrive with the configuration seed. Until then the engines use the shipped defaults." />;
  }
  return (
    <div className="space-y-6">
      <section aria-label="Unsaved policy changes" className={cn("rounded-panel border px-4 py-3", changes.length > 0 || errorCount > 0 ? "border-attention/50 bg-attention-soft" : "border-border bg-surface")}>
        {changes.length === 0 && errorCount === 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm text-muted">
              Change any value below, then review and save the changes together. Days are calendar days. Approval preset: <span className="font-medium text-ink">{CONFIG_LABELS.preset[preset]}</span> (
              <Link to={{ search: "" }} className="text-primary hover:underline">
                change it on Approval rules
              </Link>
              ).
            </p>
            <RoutingChip />
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-attention-ink">
              {changes.length} unsaved {changes.length === 1 ? "change" : "changes"}
              {errorCount > 0 && `, ${errorCount} to fix`}
            </p>
            {changes.length > 0 && (
              <ul aria-label="Changes to save" className="space-y-0.5 text-sm">
                {changes.map((c) => (
                  <li key={c.key}>
                    {c.label}: <span className="text-muted line-through">{c.from}</span> → <span className="font-medium">{c.to}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon={<Save />}
                disabled={changes.length === 0 || errorCount > 0}
                loading={write.pending}
                onClick={() =>
                  void write
                    .run({ op: "policies", changes })
                    .then(() => setDraft({}))
                    .catch(() => undefined)
                }
              >
                Save {changes.length} {changes.length === 1 ? "change" : "changes"}
              </Button>
              <Button variant="ghost" icon={<Undo2 />} onClick={() => setDraft({})}>
                Discard
              </Button>
              <RoutingChip />
              <SavedNote saved={null} error={write.error} />
            </div>
          </div>
        )}
      </section>
      {groups.map((g) => (
        <Panel key={g.group} title={g.label} bodyClassName="px-4 py-0">
          <ul className="divide-y divide-border">
            {g.settings.map((s) => (
              <Control key={s.key} s={s} value={draft[s.key] ?? policyInput(s.key, s.value)} error={errors[s.key]} onChange={(v) => setDraft({ ...draft, [s.key]: v })} />
            ))}
          </ul>
        </Panel>
      ))}
      <p className="text-xs text-muted">Timer defaults marked “Assumed default” are assumptions until the customer confirms them. Each saved key is its own write with an activity entry.</p>
    </div>
  );
}
