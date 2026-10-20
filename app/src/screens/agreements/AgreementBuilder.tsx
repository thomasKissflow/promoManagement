// The agreement builder (rebase Phase 5; design §2.8 step 1): the header, the terms (a fixed annual amount, or a slab on
// sales as bands: From inclusive, To exclusive, a blank To for no upper limit), who funds each term, an optional annexure
// note per term; the Draft gate and the routing preview run live on the same engines the submit runs. Save a draft or
// submit in one write.
import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCheck, CircleAlert, Plus, Save, Send, Trash2 } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath, recordPath } from "@/app/roles";
import { AGREEMENT_LABELS, type CalcType, type FundedBy, type RebateBase, type RebateFrequency, type VatBasis } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { useWrite } from "../shared/useWrite";
import { AGREEMENT_KEYS, builderCheck, builderInput, defaultForm, emptyTerm, type AgreementSlice, type BuilderForm, type BuilderTerm } from "./agreements.logic";

const ME = ROLE_PERSON.finance;
const L = AGREEMENT_LABELS;
const field = "h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm";
const label = "block space-y-1 text-xs text-muted";
const num = (s: string): number | null => (s.trim() === "" ? null : Number(s.replace(/,/g, "")));

function TermRow({ w, t, i, onChange, onRemove, annex, onAnnex }: {
  w: AgreementSlice; t: BuilderTerm; i: number; onChange: (t: BuilderTerm) => void; onRemove: () => void;
  annex: BuilderForm["annexure"][string] | undefined; onAnnex: (x: BuilderForm["annexure"][string]) => void;
}) {
  const id = useId();
  const e = w.agreementElements.find((x) => x.id === t.elementId);
  const set = (p: Partial<BuilderTerm>) => onChange({ ...t, ...p });
  const a = annex ?? { guidelines: "", regionBranch: "", numberOfDisplays: "" };
  return (
    <li aria-label={`Term ${i + 1}: ${t.title}`} className="space-y-3 rounded-panel border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted">Term {i + 1}</span>
        <StatusChip>{L.calcType[t.calcType]}</StatusChip>
        <Button size="sm" variant="ghost" className="ms-auto" icon={<Trash2 aria-hidden />} aria-label={`Remove term ${i + 1}`} onClick={onRemove}>
          Remove
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label htmlFor={`${id}-el`} className={label}>
          Element
          <select id={`${id}-el`} value={t.elementId} onChange={(ev) => { const el = w.agreementElements.find((x) => x.id === ev.target.value); set({ elementId: ev.target.value, title: el?.name ?? t.title, calcType: el?.slabAllowed === true ? t.calcType : "fixed" }); }} className={field}>
            {w.agreementElements.filter((x) => x.status === "active").map((x) => (
              <option key={x.id} value={x.id}>{x.name} · {L.family[x.family]}</option>
            ))}
          </select>
        </label>
        <label htmlFor={`${id}-title`} className={label}>
          Term name
          <input id={`${id}-title`} value={t.title} onChange={(ev) => set({ title: ev.target.value })} className={field} />
        </label>
        <label htmlFor={`${id}-calc`} className={label}>
          Calculation
          <select id={`${id}-calc`} value={t.calcType} onChange={(ev) => set({ calcType: ev.target.value as CalcType, slabFrom: ev.target.value === "slab" ? 0 : null, ratePct: ev.target.value === "slab" ? 1 : null, fixedAnnualAmount: ev.target.value === "fixed" ? 60_000 : null })} className={field}>
            <option value="fixed">{L.calcType.fixed}</option>
            <option value="slab" disabled={e?.slabAllowed !== true}>{L.calcType.slab}{e?.slabAllowed === true ? "" : " (sales elements only)"}</option>
          </select>
        </label>
        <label htmlFor={`${id}-freq`} className={label}>
          Frequency
          <select id={`${id}-freq`} value={t.frequency} onChange={(ev) => set({ frequency: ev.target.value as RebateFrequency })} className={field}>
            {(Object.keys(L.frequency) as RebateFrequency[]).map((k) => <option key={k} value={k}>{L.frequency[k]}</option>)}
          </select>
        </label>
        {t.calcType === "fixed" ? (
          <label htmlFor={`${id}-fixed`} className={label}>
            Fixed annual amount, AED
            <input id={`${id}-fixed`} inputMode="decimal" value={t.fixedAnnualAmount ?? ""} onChange={(ev) => set({ fixedAnnualAmount: num(ev.target.value) })} className={field} />
          </label>
        ) : (
          <>
            <label htmlFor={`${id}-from`} className={label}>
              From (inclusive), AED
              <input id={`${id}-from`} inputMode="decimal" value={t.slabFrom ?? ""} onChange={(ev) => set({ slabFrom: num(ev.target.value) })} className={field} />
            </label>
            <label htmlFor={`${id}-to`} className={label}>
              To (exclusive), blank = no limit
              <input id={`${id}-to`} inputMode="decimal" value={t.slabTo ?? ""} onChange={(ev) => set({ slabTo: num(ev.target.value) })} className={field} />
            </label>
            <label htmlFor={`${id}-rate`} className={label}>
              Rate, %
              <input id={`${id}-rate`} inputMode="decimal" value={t.ratePct ?? ""} onChange={(ev) => set({ ratePct: num(ev.target.value) })} className={field} />
            </label>
          </>
        )}
        <label htmlFor={`${id}-fund`} className={label}>
          Funded by
          <select id={`${id}-fund`} value={t.fundedBy} onChange={(ev) => set({ fundedBy: ev.target.value as FundedBy, sharedPrincipalPct: ev.target.value === "shared" ? 50 : null })} className={field}>
            {(Object.keys(L.fundedBy) as FundedBy[]).map((k) => <option key={k} value={k}>{L.fundedBy[k]}</option>)}
          </select>
        </label>
        {t.fundedBy === "shared" && (
          <label htmlFor={`${id}-share`} className={label}>
            Principal's share, %
            <input id={`${id}-share`} inputMode="decimal" value={t.sharedPrincipalPct ?? ""} onChange={(ev) => set({ sharedPrincipalPct: num(ev.target.value) })} className={field} />
          </label>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted">Annexure for this term (optional)</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <label htmlFor={`${id}-g`} className={`${label} sm:col-span-3`}>
            Guidelines
            <input id={`${id}-g`} value={a.guidelines} onChange={(ev) => onAnnex({ ...a, guidelines: ev.target.value })} className={field} />
          </label>
          <label htmlFor={`${id}-r`} className={label}>
            Region or branch
            <input id={`${id}-r`} value={a.regionBranch} onChange={(ev) => onAnnex({ ...a, regionBranch: ev.target.value })} className={field} />
          </label>
          <label htmlFor={`${id}-d`} className={label}>
            Number of displays
            <input id={`${id}-d`} inputMode="numeric" value={a.numberOfDisplays} onChange={(ev) => onAnnex({ ...a, numberOfDisplays: ev.target.value })} className={field} />
          </label>
        </div>
      </details>
    </li>
  );
}

function Builder({ w, asOf }: { w: AgreementSlice; asOf: string }) {
  const id = useId();
  const navigate = useNavigate();
  const dataSource = useDataSourceLabel();
  const [f, setF] = useState<BuilderForm>(() => defaultForm(w));
  const check = useMemo(() => builderCheck(w, f, ME, asOf), [w, f, asOf]);
  const write = useWrite((s, submit: boolean) => s.agreements.create(builderInput(f, ME, submit)));
  const set = (p: Partial<BuilderForm>) => setF((x) => ({ ...x, ...p }));
  const ready = check.issues.length === 0 && !check.blocked;
  const save = (submit: boolean) => void write.run(submit).then((a) => navigate(recordPath("finance", "agreements", a.id))).catch(() => undefined);
  const slabEl = w.agreementElements.find((e) => e.slabAllowed && e.status === "active");
  const fixedEl = w.agreementElements.find((e) => !e.isSalesBased && e.status === "active");
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="New trade agreement"
        meta="The header, the terms and who funds them. The gate and routing below are the same rules the submit runs."
        chips={<StatusChip>{dataSource}</StatusChip>}
        actions={<ButtonLink to={pagePath("finance", "agreements")}>Cancel</ButtonLink>}
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <Panel title="Agreement">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label htmlFor={`${id}-t`} className={`${label} sm:col-span-2 lg:col-span-3`}>
                Title
                <input id={`${id}-t`} value={f.title} onChange={(e) => set({ title: e.target.value })} className={field} />
              </label>
              <label htmlFor={`${id}-p`} className={label}>
                Principal
                <select id={`${id}-p`} value={f.principalId} onChange={(e) => set({ principalId: e.target.value })} className={field}>
                  {w.principals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label htmlFor={`${id}-c`} className={label}>
                Customer (chain)
                <select id={`${id}-c`} value={f.customerAccountId} onChange={(e) => { const r = w.retailPartners.find((x) => x.id === e.target.value); set({ customerAccountId: e.target.value, routingSalesUnitId: r?.salesUnitId ?? f.routingSalesUnitId, settlementAccount: r?.settlementAccount ?? "" }); }} className={field}>
                  {w.retailPartners.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
              <label htmlFor={`${id}-u`} className={label}>
                Routing sales unit
                <select id={`${id}-u`} value={f.routingSalesUnitId} onChange={(e) => set({ routingSalesUnitId: e.target.value })} className={field}>
                  {w.salesUnits.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
              <label htmlFor={`${id}-k`} className={label}>
                Kind
                <select id={`${id}-k`} value={f.kind} onChange={(e) => set({ kind: e.target.value as BuilderForm["kind"] })} className={field}>
                  <option value="new">{L.kind.new}</option>
                  <option value="renewal">{L.kind.renewal}</option>
                </select>
              </label>
              <label htmlFor={`${id}-s`} className={label}>
                Start
                <input id={`${id}-s`} type="date" value={f.start} onChange={(e) => set({ start: e.target.value })} className={field} />
              </label>
              <label htmlFor={`${id}-e`} className={label}>
                End (last day)
                <input id={`${id}-e`} type="date" value={f.end} onChange={(e) => set({ end: e.target.value })} className={field} />
              </label>
              <label htmlFor={`${id}-b`} className={label}>
                Rebate base
                <select id={`${id}-b`} value={f.rebateBase} onChange={(e) => set({ rebateBase: e.target.value as RebateBase })} className={field}>
                  {(Object.keys(L.rebateBase) as RebateBase[]).map((k) => <option key={k} value={k}>{L.rebateBase[k]}</option>)}
                </select>
              </label>
              <label htmlFor={`${id}-v`} className={label}>
                VAT basis
                <select id={`${id}-v`} value={f.vatBasis} onChange={(e) => set({ vatBasis: e.target.value as VatBasis })} className={field}>
                  <option value="excluding">{L.vatBasis.excluding}</option>
                  <option value="including">{L.vatBasis.including}</option>
                </select>
              </label>
              <label htmlFor={`${id}-sa`} className={label}>
                Settlement account
                <input id={`${id}-sa`} value={f.settlementAccount} onChange={(e) => set({ settlementAccount: e.target.value })} className={field} />
              </label>
            </div>
          </Panel>
          <Panel
            title={`Terms · ${f.terms.length}`}
            actions={
              <>
                <Button size="sm" icon={<Plus aria-hidden />} onClick={() => set({ terms: [...f.terms, emptyTerm(fixedEl, "fixed")] })}>Fixed term</Button>
                <Button size="sm" icon={<Plus aria-hidden />} onClick={() => { const last = [...f.terms].reverse().find((t) => t.calcType === "slab"); set({ terms: [...f.terms, last !== undefined ? { ...emptyTerm(slabEl, "slab"), elementId: last.elementId, title: last.title, fundedBy: last.fundedBy, sharedPrincipalPct: last.sharedPrincipalPct, slabFrom: last.slabTo ?? 0, slabTo: null, ratePct: (last.ratePct ?? 0) + 0.5 } : emptyTerm(slabEl, "slab")] }); }}>Slab band</Button>
              </>
            }
          >
            <p className="mb-3 text-xs text-muted">A slab is several bands of the same element and name: each band starts where the one before ends; the whole period's sales earn the rate of the band they fall in.</p>
            <ul className="space-y-3">
              {f.terms.map((t, i) => (
                <TermRow
                  key={t.key} w={w} t={t} i={i}
                  onChange={(x) => set({ terms: f.terms.map((y) => (y.key === t.key ? x : y)) })}
                  onRemove={() => set({ terms: f.terms.filter((y) => y.key !== t.key) })}
                  annex={f.annexure[t.key]} onAnnex={(x) => set({ annexure: { ...f.annexure, [t.key]: x } })}
                />
              ))}
            </ul>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:sticky xl:top-6 xl:col-span-4">
          <Panel title="Draft gate" actions={<RulesChip />}>
            <section className="space-y-2 text-sm">
              {check.issues.length === 0 ? (
                <p className="flex items-center gap-2 text-proof"><CheckCheck className="size-4" aria-hidden /> Ready: dates, terms and bands are valid.</p>
              ) : (
                <ul className="space-y-1">
                  {check.issues.map((x) => (
                    <li key={x} className="flex gap-2 text-critical-ink"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{x}</li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted">Fixed terms: {formatAed(check.fixedYear)} a year. Sales terms accrue from the simulated ERP sell-in each period.</p>
            </section>
          </Panel>
          <Panel title="Routing at submit" actions={<RulesChip label="Directory" />}>
            <section aria-label="Routing preview" className="space-y-2 text-sm">
              {check.levels.map((l) => <p key={l}>{l}</p>)}
              <p>{check.principalStep ? "Principal approval runs (workspace access)." : "Principal approval does not run."}</p>
              {check.supersedes.length > 0 && <p className="rounded-control border border-attention/40 bg-attention-soft px-2 py-1 text-attention-ink">On activation it supersedes {check.supersedes.join(", ")} (same principal, entity and customer).</p>}
              {check.routing.length > 0 && (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer">Why these approvers</summary>
                  <ul className="mt-1 list-disc space-y-0.5 ps-4">{check.routing.map((r) => <li key={r}>{r}</li>)}</ul>
                </details>
              )}
            </section>
          </Panel>
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={<Save aria-hidden />} disabled={!ready} loading={write.pending} onClick={() => save(false)}>Save draft</Button>
            <Button variant="primary" icon={<Send aria-hidden />} disabled={!ready} loading={write.pending} onClick={() => save(true)}>Submit for approval</Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AgreementBuilder({ asOf }: { asOf: string }) {
  const slice = useWorldSlice(AGREEMENT_KEYS);
  return (
    <Loaded slice={slice} label="Agreement builder" skeleton={<PageSkeleton />}>
      {(w) => <Builder w={w} asOf={asOf} />}
    </Loaded>
  );
}
