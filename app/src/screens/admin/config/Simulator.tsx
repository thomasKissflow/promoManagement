import { useId, useMemo, useState, type ReactNode } from "react";
import { CircleUser, Route, ShieldAlert } from "lucide-react";
import type { LevelRouting, LevelStatus } from "@/domain/engines";
import { CONFIG_LABELS } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { defaultSimForm, runSimulator, type HubSlice, type SimForm } from "../config.logic";
import { parseNumber } from "../configForm.logic";
import { fieldClass } from "./parts";

const L = CONFIG_LABELS;
const STATUS: Record<LevelStatus, { label: string; tone: Tone }> = {
  assigned: { label: "Assigned", tone: "proof" },
  skipped: { label: "Skipped", tone: "attention" },
  blocked: { label: "Blocked", tone: "critical" },
  off: { label: "Off", tone: "neutral" }
};

function LevelCard({ l }: { l: LevelRouting }) {
  const s = STATUS[l.status];
  return (
    <li className={cn("min-w-0 space-y-1.5 rounded-panel border p-3", l.status === "blocked" ? "border-critical/40" : "border-border", l.status === "off" && "opacity-75")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted tabular-nums">Level {l.level}</span>
        <span className="min-w-0 flex-1 font-semibold">{l.label}</span>
        <StatusChip tone={s.tone}>{s.label}</StatusChip>
      </div>
      {l.position !== null && <p className="text-xs text-muted">{L.position[l.position]} · {L.levelMode[l.mode]}</p>}
      {l.approvers.length > 0 && (
        <ul aria-label={`Level ${l.level} approvers`} className="space-y-0.5 text-sm">
          {l.approvers.map((a) => (
            <li key={a.personId} className="flex items-center gap-1.5">
              <CircleUser className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="font-medium">{a.name}</span>
              {a.coveringForName !== null && <span className="text-muted">covering for {a.coveringForName}</span>}
            </li>
          ))}
          {l.approvers.length > 1 && <li className="text-xs text-muted">Joint: any one may approve</li>}
        </ul>
      )}
      {l.escalation !== null && l.escalation.approvers.length > 0 && (
        <p className="text-xs text-muted">
          If overdue: {l.escalation.approvers.map((a) => a.name).join(" or ")}
          {l.escalation.source !== "directory" && " (fallback chain)"}
        </p>
      )}
      {l.escalation?.source === "admin" && <p className="text-xs text-muted">If overdue: the Admin queue</p>}
      <details className="text-xs">
        <summary className="cursor-pointer text-primary hover:underline">Why</summary>
        <ul className="mt-1 list-disc space-y-0.5 ps-4 text-muted">
          {l.explanation.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** "Who would approve this?" (design v2 §3.3): the routing engine on a scope built from the masters, as submit will run it once Phase 2 switches promotions to these rules. */
export function Simulator({ w, asOf }: { w: HubSlice; asOf: string }) {
  const base = useId();
  const [form, setForm] = useState<SimForm>(() => defaultSimForm(w, asOf));
  const out = useMemo(() => runSimulator(form, w, asOf), [form, w, asOf]);
  const set = <K extends keyof SimForm>(k: K, v: SimForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const r = out.result;
  const initiators = w.people.filter((p) => p.orgKind === "distributor" && (p.status ?? "active") === "active").sort((a, b) => (a.role === "trade" ? -1 : 0) - (b.role === "trade" ? -1 : 0) || a.name.localeCompare(b.name));
  const account = w.retailPartners.find((x) => x.id === form.customerAccountId);
  const amount = parseNumber(form.amount);
  const field = (k: keyof SimForm, label: string, control: ReactNode, help?: string) => (
    <div className="min-w-0 space-y-1">
      <label htmlFor={`${base}-${k}`} className="block text-sm font-medium">
        {label}
      </label>
      {control}
      {(out.errors[k] ?? help) !== undefined && (
        <p id={`${base}-${k}-help`} className={cn("text-xs", out.errors[k] !== undefined ? "text-critical-ink" : "text-muted")}>
          {out.errors[k] ?? help}
        </p>
      )}
    </div>
  );
  const sel = (k: keyof SimForm, options: Array<{ value: string; label: string }>, blank?: string) => (
    <select
      id={`${base}-${k}`}
      value={form[k]}
      aria-describedby={out.errors[k] !== undefined ? `${base}-${k}-help` : undefined}
      onChange={(e) => set(k, e.target.value as never)}
      className={cn(fieldClass, "border-border")}
    >
      {blank !== undefined && <option value="">{blank}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  const num = (k: keyof SimForm, unit: string) => (
    <div className="flex items-center gap-1.5">
      {unit === "AED" && <span className="text-sm text-muted">AED</span>}
      <input
        id={`${base}-${k}`}
        inputMode="decimal"
        value={form[k]}
        aria-invalid={out.errors[k] !== undefined || undefined}
        aria-describedby={`${base}-${k}-help`}
        onChange={(e) => set(k, e.target.value.replace(/[^\d.,]/g, "") as never)}
        className={cn(fieldClass, out.errors[k] !== undefined ? "border-critical" : "border-border", "tabular-nums")}
      />
      {unit !== "AED" && <span className="text-sm text-muted">{unit}</span>}
    </div>
  );
  return (
    <Panel title="Who would approve this?" actions={<RulesChip label="Routing engine" />}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <form aria-label="Sample item" className="grid grid-cols-1 content-start gap-3 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          {field("process", "Process", sel("process", [{ value: "activity", label: "Trade activity" }, { value: "agreement", label: "Trade agreement" }, { value: "retro", label: "Retroactive activity" }]))}
          {field("initiatorId", "Raised by", sel("initiatorId", initiators.map((p) => ({ value: p.id, label: `${p.name} · ${p.title}` }))), "Never approves their own item")}
          {field("principalId", "Principal", sel("principalId", w.principals.map((p) => ({ value: p.id, label: p.name }))))}
          {field("customerAccountId", "Customer account", sel("customerAccountId", w.retailPartners.map((p) => ({ value: p.id, label: p.name })), "None: choose the scope below"), account === undefined ? undefined : `${w.salesUnits.find((u) => u.id === account.salesUnitId)?.name ?? "No unit"} · ${account.customerGroup === undefined ? "no group" : L.customerGroup[account.customerGroup]}`)}
          {field("salesUnitId", "Sales unit", sel("salesUnitId", w.salesUnits.filter((u) => u.status === "active").map((u) => ({ value: u.id, label: u.name })), account === undefined ? "Not set" : "From the account"))}
          {field("customerGroup", "Customer group", sel("customerGroup", Object.entries(L.customerGroup).map(([value, label]) => ({ value, label })), account === undefined ? "Not set" : "From the account"))}
          {field("activityTypeId", "Activity type", sel("activityTypeId", w.activityTypes.filter((t) => t.status === "active").map((t) => ({ value: t.id, label: t.name })), "Any type"))}
          {field("cofundingPct", "Principal co-funding", num("cofundingPct", "%"))}
          {field("amount", "Amount", num("amount", "AED"), amount === null ? undefined : formatAed(amount))}
          {field("utilisationPct", "Envelope use after the plan", num("utilisationPct", "%"), "Blank: no envelope")}
          {field("asOfDay", "Route as of", <input id={`${base}-asOfDay`} type="date" value={form.asOfDay} onChange={(e) => set("asOfDay", e.target.value)} className={cn(fieldClass, "border-border tabular-nums")} />, "A cover shows inside its dates")}
        </form>
        <section aria-label="Routing result" aria-live="polite" className="min-w-0 space-y-3">
          {r === null ? (
            <p className="rounded-panel border border-dashed border-border px-3 py-6 text-center text-sm text-muted">Fix the highlighted fields to route the sample.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {r.blocked ? (
                  <StatusChip tone="critical" icon={<ShieldAlert aria-hidden />}>Blocked under these rules</StatusChip>
                ) : (
                  <StatusChip tone="proof" icon={<Route aria-hidden />}>Routes</StatusChip>
                )}
                <StatusChip>{L.preset[r.preset]} preset</StatusChip>
                <StatusChip tone={r.funds.runs ? "primary" : "neutral"}>{r.funds.runs ? "Funds review runs" : "No funds review"}</StatusChip>
                <StatusChip tone={r.principal.runs ? "primary" : "neutral"}>{r.principal.runs ? "Principal approves" : "No principal step"}</StatusChip>
                <span className="ms-auto font-mono text-[11px] text-muted" title="Hash over the scope, rules, rows and persons">#{r.hash}</span>
              </div>
              {r.blockReasons.length > 0 && (
                <ul aria-label="Why these rules would block submit" className="space-y-1 rounded-control border border-critical/30 bg-critical-soft px-3 py-2 text-sm text-critical-ink">
                  {r.blockReasons.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              {r.warnings.length > 0 && (
                <ul aria-label="Warnings" className="space-y-1 rounded-control border border-attention/40 bg-attention-soft px-3 py-2 text-sm text-attention-ink">
                  {r.warnings.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              <ol aria-label="Levels" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {r.levels.map((l) => (
                  <LevelCard key={l.level} l={l} />
                ))}
              </ol>
              <p className="text-xs text-muted">{r.plan.explanation.join(" ")} Labels come from the stage map; people from the directory, with delegation and segregation of duties applied.</p>
            </>
          )}
        </section>
      </div>
    </Panel>
  );
}
