import { useId, useMemo, useState } from "react";
import { postingRuleIssues, type PostingDocument } from "@/domain/engines";
import { CONFIG_LABELS, type GlAccount, type PostingRule, type PostingRuleKind, type PrincipalMargin, type TaxClass } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { defaultPostingForm, postingRulesCsv, runPosting, type HubSlice, type PostingForm } from "../config.logic";
import { CrudPanel } from "./CrudPanel";
import { fieldClass } from "./parts";

const L = CONFIG_LABELS;
const DOC_LABEL: Record<PostingDocument["kind"], string> = {
  customer_credit_note: "Customer credit note", principal_debit_note: "Principal debit note", principal_fund_draw: "Principal fund draw", distributor_share: "Distributor share", margin_adjustment: "Margin adjustment"
};
const money = (n: number) => formatAed(n, { fils: true });
const dash = (s: string | null) => s ?? "—";

function PostingPreviewPanel({ w }: { w: HubSlice }) {
  const base = useId();
  const [form, setForm] = useState<PostingForm>(() => defaultPostingForm(w));
  const { preview, error } = useMemo(() => runPosting(form, w), [form, w]);
  const set = <K extends keyof PostingForm>(k: K, v: PostingForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const classes = [...new Set(w.taxClasses.filter((t) => t.status === "active").map((t) => t.classCode))];
  const label = (k: keyof PostingForm, text: string) => (
    <label htmlFor={`${base}-${k}`} className="block text-sm font-medium">
      {text}
    </label>
  );
  const select = (k: keyof PostingForm, options: Array<{ value: string; label: string }>) => (
    <select id={`${base}-${k}`} value={form[k]} onChange={(e) => set(k, e.target.value as never)} className={cn(fieldClass, "border-border")}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  const principal = w.principals.find((p) => p.id === form.principalId);
  return (
    <Panel title="Posting preview on a sample" actions={<RulesChip label="Posting engine" />}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <form aria-label="Sample claim" className="grid grid-cols-1 content-start gap-3 sm:grid-cols-2 xl:grid-cols-1" onSubmit={(e) => e.preventDefault()}>
          <div className="space-y-1">
            {label("principalId", "Principal")}
            {select("principalId", w.principals.map((p) => ({ value: p.id, label: p.name })))}
            {principal !== undefined && (
              <p className="text-xs text-muted">
                Origin {principal.originCountry ?? "as the entity"} · {principal.fundAccount == null ? "no fund account" : `fund account ${principal.fundAccount}`}
              </p>
            )}
          </div>
          <div className="space-y-1">
            {label("customerAccountId", "Customer account")}
            {select("customerAccountId", w.retailPartners.map((p) => ({ value: p.id, label: p.name })))}
          </div>
          <div className="space-y-1">
            {label("activityTypeId", "Activity type")}
            {select("activityTypeId", w.activityTypes.filter((t) => t.status === "active").map((t) => ({ value: t.id, label: `${t.name} (${L.postingClass[t.postingClass].toLowerCase()})` })))}
          </div>
          <div className="space-y-1">
            {label("taxClass", "Line tax class")}
            {select("taxClass", classes.map((c) => ({ value: c, label: w.taxClasses.find((t) => t.classCode === c)?.name ?? c })))}
          </div>
          <div className="space-y-1">
            {label("gross", "Claimed amount, tax included")}
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted">AED</span>
              <input id={`${base}-gross`} inputMode="decimal" value={form.gross} onChange={(e) => set("gross", e.target.value.replace(/[^\d.,]/g, ""))} className={cn(fieldClass, "border-border tabular-nums")} />
            </div>
          </div>
          <div className="space-y-1">
            {label("cofundingPct", "Principal co-funding")}
            <div className="flex items-center gap-1.5">
              <input id={`${base}-cofundingPct`} inputMode="decimal" value={form.cofundingPct} onChange={(e) => set("cofundingPct", e.target.value.replace(/[^\d.,]/g, ""))} className={cn(fieldClass, "border-border tabular-nums")} />
              <span className="text-sm text-muted">%</span>
            </div>
          </div>
          <div className="space-y-1">
            {label("fund", "Principal fund position")}
            {select("fund", [{ value: "covers", label: "Covers the recovery" }, { value: "short", label: "Does not cover it" }, { value: "unknown", label: "Unknown (fund check NA)" }])}
          </div>
        </form>
        <section aria-label="Posting documents" aria-live="polite" className="min-w-0 space-y-3">
          {preview === null ? (
            <p className="rounded-panel border border-dashed border-border px-3 py-6 text-center text-sm text-muted">{error}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip tone={preview.status === "ready" ? "proof" : "critical"}>{preview.status === "ready" ? "Ready to post" : "Posting blocked"}</StatusChip>
                <StatusChip>{L.principalOrigin[preview.origin]} principal</StatusChip>
                <StatusChip>Fund check {L.fundCheck[preview.fundCheck]}</StatusChip>
                {preview.method !== null && <StatusChip>{L.recoveryMethod[preview.method]}</StatusChip>}
                <StatusChip>Margin {preview.marginPct}%</StatusChip>
              </div>
              {preview.issues.length > 0 && (
                <ul aria-label="Why posting is blocked" className="space-y-1 rounded-control border border-critical/30 bg-critical-soft px-3 py-2 text-sm text-critical-ink">
                  {preview.issues.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              )}
              <div data-scroll-x className="relative overflow-x-auto rounded-panel border border-border">
                <table className="w-full min-w-[720px] border-collapse text-sm">
                  <caption className="sr-only">Posting documents for the sample</caption>
                  <thead>
                    <tr className="border-b border-border text-xs text-muted">
                      {["Document", "Net", "Tax", "Amount", "Doc type", "Key", "Tax code", "Account"].map((h, i) => (
                        <th key={h} scope="col" className={cn("h-9 px-3 font-medium", i >= 1 && i <= 3 ? "text-end" : "text-start")}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.documents.map((d) => (
                      <tr key={d.kind} className="border-b border-border last:border-0">
                        <th scope="row" className="px-3 py-2 text-start font-medium">{DOC_LABEL[d.kind]}</th>
                        <td className="px-3 py-2 text-end tabular-nums">{money(d.net)}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{money(d.tax)}</td>
                        <td className="px-3 py-2 text-end font-semibold tabular-nums">{money(d.amount)}</td>
                        <td className="px-3 py-2 font-mono text-xs">{dash(d.documentType)}</td>
                        <td className="px-3 py-2 font-mono text-xs">{dash(d.postingKey)}</td>
                        <td className="px-3 py-2 font-mono text-xs">{dash(d.taxCode)}</td>
                        <td className="px-3 py-2 font-mono text-xs">{dash(d.account)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-sm tabular-nums">
                Recovery {money(preview.totals.recovery)} + distributor share {money(preview.totals.distributorShare)} + margin adjustment {money(preview.totals.marginAdjustment)} = base {money(preview.totals.base)}
                <span className="text-muted"> (claimed {money(preview.totals.gross)} less tax {money(preview.totals.tax)}, each line at its own rate).</span>
              </p>
              <p className="text-xs text-muted">Zero documents are left out. Rules and accounts come from the tables below. Each round parked at posting approval posts through this split (Simulated ERP).</p>
            </>
          )}
        </section>
      </div>
    </Panel>
  );
}

const KIND_KEYS = Object.keys(L.postingRuleKind) as PostingRuleKind[];
const opt = (m: Record<string, string>, v: string | null) => (v === null ? "—" : (m[v] ?? v));

export function FinanceTab({ w, asOf }: { w: HubSlice; asOf: string }) {
  const [kind, setKind] = useState<PostingRuleKind>("recovery");
  const country = w.legalEntities.find((e) => e.status === "active")?.country ?? "AE";
  const principal = (id: string) => w.principals.find((p) => p.id === id)?.name ?? id;
  const ruleIssues = useMemo(() => postingRuleIssues(w.postingRules, w.taxClasses), [w.postingRules, w.taxClasses]);
  return (
    <div className="space-y-6">
      <PostingPreviewPanel w={w} />
      <CrudPanel
        collection="taxClasses"
        w={w}
        asOf={asOf}
        title="Tax classes"
        noun="tax class"
        nameOf={(t: TaxClass) => `${t.name} (${t.country})`}
        retired={(t: TaxClass) => t.status === "retired"}
        columns={[
          { key: "code", header: "Class", cell: (t) => <span className="font-mono text-xs">{t.classCode}</span> },
          { key: "name", header: "Name", cell: (t) => <span className="font-medium">{t.name}</span> },
          { key: "country", header: "Country", cell: (t) => t.country },
          { key: "kind", header: "Kind", hideOnMobile: true, cell: (t) => L.taxKind[t.kind] },
          { key: "rate", header: "Rate", align: "end", cell: (t) => `${t.ratePct}%` },
          { key: "taxCode", header: "Tax code", hideOnMobile: true, cell: (t) => <span className="font-mono text-xs">{t.taxCode}</span> }
        ]}
        empty={{ title: "No tax classes", body: "Add a class per country with its rate; every line is taxed at its own class." }}
        footnote="A gross claim splits per line as base = gross ÷ (1 + rate) and tax = gross − base; totals are sums of the rounded lines."
      />
      <CrudPanel
        collection="postingRules"
        w={w}
        asOf={asOf}
        title="Posting rules"
        noun="posting rule"
        rows={w.postingRules.filter((r) => r.kind === kind)}
        blankExtra={kind === "recovery" ? {} : kind === "principal_tax" ? { kind, method: null, debitNoteRequired: null, entityCountry: country, taxCalculated: true } : { kind, principalOrigin: null, fundCheck: null, method: null, debitNoteRequired: null, customerCountry: country }}
        nameOf={(r: PostingRule) => r.id}
        retired={(r: PostingRule) => r.status === "retired"}
        issues={ruleIssues}
        csv={{ filename: "posting-rules.csv", build: () => postingRulesCsv(w.postingRules) }}
        toolbar={
          <div role="group" aria-label="Rule kind" className="flex flex-wrap gap-1">
            {KIND_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={cn("min-h-7 rounded-control border px-2.5 text-sm font-medium", kind === k ? "border-primary bg-primary text-on-primary" : "border-border bg-bg hover:bg-surface")}
              >
                {L.postingRuleKind[k]} <span className="tabular-nums opacity-80">({w.postingRules.filter((r) => r.kind === k && r.status === "active").length})</span>
              </button>
            ))}
          </div>
        }
        columns={[
          {
            key: "key", header: "When",
            cell: (r) => (
              <span className="block py-1.5 text-sm">
                {[r.entityCountry === null ? null : `Entity ${r.entityCountry}`, r.customerCountry === null ? null : `Customer ${r.customerCountry}`, opt(L.principalOrigin, r.principalOrigin), opt(L.postingClass, r.postingClass), r.fundCheck === null ? null : `Fund ${L.fundCheck[r.fundCheck]}`]
                  .filter((x) => x !== null && x !== "—")
                  .join(" · ")}
              </span>
            )
          },
          { key: "method", header: "Method", cell: (r) => opt(L.recoveryMethod, r.method) },
          { key: "doc", header: "Doc type · key", hideOnMobile: true, cell: (r) => <span className="font-mono text-xs">{dash(r.documentType)} · {dash(r.postingKey)}</span> },
          { key: "tax", header: "Tax code", hideOnMobile: true, cell: (r) => <span className="font-mono text-xs">{dash(r.taxCode)}{r.taxCalculated === true ? " (taxed)" : r.taxCalculated === false ? " (untaxed)" : ""}</span> }
        ]}
        empty={{ title: "No rules of this kind", body: "Add one, or posting blocks with a configuration alert for items that need it." }}
        footnote="Recovery decides the method by principal origin, posting class and the three-state fund check; principal tax decides whether the debit note is taxed; customer document decides the credit note's codes. Codes are neutral placeholders."
        wide
      />
      <CrudPanel
        collection="glAccounts"
        w={w}
        asOf={asOf}
        title="GL accounts"
        noun="GL account"
        nameOf={(g: GlAccount) => g.name}
        retired={(g: GlAccount) => g.status === "retired"}
        columns={[
          { key: "component", header: "Component", cell: (g) => <StatusChip>{L.glComponent[g.component]}</StatusChip> },
          { key: "name", header: "Account", cell: (g) => <span className="font-medium">{g.name}</span> },
          { key: "account", header: "Number", cell: (g) => <span className="font-mono text-xs">{g.account}</span> },
          { key: "codes", header: "Doc type · key · tax", hideOnMobile: true, cell: (g) => <span className="font-mono text-xs">{g.documentType} · {g.postingKey} · {g.taxCode}</span> }
        ]}
        empty={{ title: "No GL accounts", body: "Add the accounts for the distributor share, the margin adjustment and fund clearing." }}
      />
      <CrudPanel
        collection="principalMargins"
        w={w}
        asOf={asOf}
        title="Principal margins"
        noun="principal margin"
        nameOf={(m: PrincipalMargin) => `${principal(m.principalId)} ${m.activityTypeId === null ? L.activityClass[m.activityClass ?? "promotion"] : (w.activityTypes.find((t) => t.id === m.activityTypeId)?.name ?? m.activityTypeId)}`}
        retired={(m: PrincipalMargin) => m.status === "retired"}
        columns={[
          { key: "principal", header: "Principal", cell: (m) => <span className="font-medium">{principal(m.principalId)}</span> },
          { key: "applies", header: "Applies to", cell: (m) => (m.activityTypeId !== null ? `Type: ${w.activityTypes.find((t) => t.id === m.activityTypeId)?.name ?? m.activityTypeId}` : `Class: ${L.activityClass[m.activityClass ?? "promotion"]}`) },
          { key: "pct", header: "Margin", align: "end", cell: (m) => `${m.marginPct}%` }
        ]}
        empty={{ title: "No margins", body: "No row means 0%. Add a margin per principal for a whole class or one activity type." }}
        footnote="No row means 0%. A type row beats a class row. Recovery = co-funding × (1 − margin) × base; the margin share posts as an adjustment."
      />
    </div>
  );
}
