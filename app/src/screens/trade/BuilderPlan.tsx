// The builder's plan steps: Proposal, Scope, Mechanics & lines. Every save goes through promotions.updateDraft and is
// read back (SavedNote); the view re-computes from the engines when the write lands.
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Save, Undo2 } from "lucide-react";
import { actorFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDate, formatDateTime, formatPct, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useNow } from "@/services/clock-context";
import type { DraftPatch } from "@/services/contracts";
import { Button } from "@/ui/Button";
import { DataTable, type Column } from "@/ui/DataTable";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { CLAIM_FORMAT_LABEL } from "../shared/labels";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { bannerOf, type BuilderView, type LineRow, type MechanicGroup } from "./builder.logic";
import { applyLineEdits, editSummary, proposalForm, proposalPatch, type LineEdits, type ProposalForm } from "./builderForms.logic";
import { formatCases } from "./reviews.logic";
import { PlannerRationale } from "../shared/PlannerRationale";
import { ActivityPanel, LumpSumLine } from "./BuilderActivity";

export const field = "h-11 w-full rounded-control border border-border bg-bg px-2.5 text-sm disabled:bg-surface disabled:text-muted sm:h-9";
const cell = "h-8 w-24 rounded-control border border-border bg-bg px-2 text-end text-sm tabular-nums disabled:bg-surface";
const reviewLink = (id: string) => recordHref("trade", "review", id) ?? pagePath("trade", "reviews");

/** One updateDraft for the current plan, as Rania. */
export function useDraftWrite(v: BuilderView) {
  return useWrite((s, patch: DraftPatch) => s.promotions.updateDraft(v.promotion.id, patch, actorFor("trade")));
}

function Locked({ v }: { v: BuilderView }) {
  if (v.editable) return null;
  return <p className="rounded-control border border-border bg-surface px-3 py-2 text-sm text-muted">{v.promotion.name} is {v.statusLabel.toLowerCase()}. The plan is locked; a change needs an authorised revision.</p>;
}

// ── Proposal ─────────────────────────────────────────────────────────────────────

function OriginCard({ v }: { v: BuilderView }) {
  const now = useNow();
  const o = v.origin;
  if (o === null) return null;
  return (
    <Panel title="Where this draft came from">
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <AgentChip name={AGENTS.next_cycle_planner.name} kind="ai+rules" />
          {o.run !== null && (
            <span className="text-muted tabular-nums">
              drafted {relativeTime(o.run.at, now)}
              {o.run.confidence !== null && ` · confidence ${formatPct(o.run.confidence)} at the time of the run`}
            </span>
          )}
        </div>
        <p>
          The planner drafted this plan from the <Link to={reviewLink(o.sourceId)} className="font-medium text-primary hover:underline">{o.sourceName} review</Link>: it ranks mechanics by the return they made and fits the mix inside the envelope and the window. It drafts; it never submits.
        </p>
        <PlannerRationale recommendationId={o.recommendationId} sourceName={o.sourceName} draftName={v.promotion.name} mix={o.mix} stored={o.rationale} by={actorFor("trade")} />
      </div>
    </Panel>
  );
}

function Parties({ v }: { v: BuilderView }) {
  const agreed = v.proposal.agreedAt;
  const status = { distributor: "Proposes and owns the plan", principal: `Funds it from ${v.envelopeName}`, retail: v.proposal.partnerCommitment !== null ? `Committed: ${v.proposal.partnerCommitment}` : "Slots not committed yet" } as const;
  return (
    <Panel
      title="Three parties"
      actions={
        agreed !== null ? (
          <StatusChip tone="proof" icon={<Check aria-hidden />}>Agreed {formatDate(agreed)}</StatusChip>
        ) : v.activity !== null && !v.activity.prePlan ? (
          <StatusChip>Principal approves after the levels</StatusChip>
        ) : (
          <StatusChip tone="attention">Not agreed yet</StatusChip>
        )
      }
    >
      <ul className="space-y-3 text-sm" aria-label="The three parties to the proposal">
        {v.proposal.parties.map((x) => (
          <li key={x.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
            <span aria-hidden className="mt-0.5 grid size-8 place-items-center rounded-full bg-surface text-xs font-semibold text-muted ring-1 ring-border">
              {x.org
                .split(" ")
                .slice(0, 2)
                .map((w) => w[0])
                .join("")}
            </span>
            <span className="min-w-0">
              <span className="block font-medium">{x.org}</span>
              <span className="block text-muted">
                {x.person} · {x.role}
              </span>
              <span className={cn("block text-xs", x.key === "retail" && v.proposal.partnerCommitment === null ? "text-attention-ink" : "text-muted")}>{status[x.key]}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function ProposalStep({ v, asOf }: { v: BuilderView; asOf: string }) {
  const today = asOf.slice(0, 10);
  const ids = { objective: useId(), metric: useId(), commitment: useId(), start: useId(), end: useId(), agree: useId(), agreedOn: useId() };
  const [form, setForm] = useState<ProposalForm>(() => proposalForm(v, today));
  const write = useDraftWrite(v);
  const { patch, error } = proposalPatch(v, form, today);
  const set = (k: keyof ProposalForm, value: string | boolean) => setForm((f) => ({ ...f, [k]: value }));
  const banner = bannerOf(v.partnerName);
  const save = async () => {
    if (patch === null) return;
    await write
      .run(patch)
      .then(() => setForm((f) => ({ ...f, agree: false })))
      .catch(() => undefined);
  };
  const prePlan = v.activity === null || v.activity.prePlan;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="min-w-0 space-y-6">
      {v.activity !== null && <ActivityPanel v={v} a={v.activity} />}
      <Panel title={v.activity !== null ? "Proposal" : "Three-party proposal"}>
        <div className="space-y-4 text-sm">
          <Locked v={v} />
          <div className="space-y-1.5">
            <label htmlFor={ids.objective} className="block font-medium">
              Objective
            </label>
            <textarea id={ids.objective} rows={2} disabled={!v.editable} value={form.objective} onChange={(e) => set("objective", e.target.value)} className="w-full rounded-control border border-border bg-bg p-2.5 text-sm disabled:bg-surface disabled:text-muted" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={ids.metric} className="block font-medium">
              Success metric
            </label>
            <input id={ids.metric} disabled={!v.editable} value={form.successMetric} onChange={(e) => set("successMetric", e.target.value)} className={field} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={ids.commitment} className="block font-medium">
              {banner}&apos;s commitment
            </label>
            <input id={ids.commitment} disabled={!v.editable} value={form.partnerCommitment} placeholder="Slots or quantities, e.g. 14 gondola ends from week 1" onChange={(e) => set("partnerCommitment", e.target.value)} className={field} />
            <p className="text-xs text-muted">What the retailer commits in return. The bounce check flags it as advisory while it is empty.</p>
          </div>
          <fieldset className="space-y-1.5">
            <legend className="font-medium">Promotion window</legend>
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              <label htmlFor={ids.start} className="space-y-1">
                <span className="block text-xs text-muted">Starts</span>
                <input id={ids.start} type="date" disabled={!v.editable} value={form.start} onChange={(e) => set("start", e.target.value)} className={field} />
              </label>
              <label htmlFor={ids.end} className="space-y-1">
                <span className="block text-xs text-muted">Ends (last day)</span>
                <input id={ids.end} type="date" disabled={!v.editable} value={form.end} onChange={(e) => set("end", e.target.value)} className={field} />
              </label>
            </div>
            {v.proposal.windowName !== null && (
              <p className="text-xs text-muted">
                Seasonal window: {v.proposal.windowName}
                {v.proposal.windowApprox ? ", dates confirmed by the calendar later" : ""}. The envelope covers {v.proposal.envelopePeriod}.
              </p>
            )}
          </fieldset>
          <fieldset className="space-y-2 rounded-panel border border-border p-3">
            <legend className="px-1 font-medium">Three-party agreement</legend>
            {!prePlan && v.proposal.agreedAt === null ? (
              <p className="text-muted">Not needed before planning: {v.principalName} approves after the internal levels (checkpoint Post-approval).</p>
            ) : v.proposal.agreedAt !== null ? (
              <p className="flex flex-wrap items-center gap-2">
                <StatusChip tone="proof" icon={<Check aria-hidden />}>
                  Recorded
                </StatusChip>
                Agreed on {formatDate(v.proposal.agreedAt)}.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <label htmlFor={ids.agree} className="inline-flex items-center gap-2">
                  <input id={ids.agree} type="checkbox" disabled={!v.editable} checked={form.agree} onChange={(e) => set("agree", e.target.checked)} className="size-4 accent-[var(--primary)]" />
                  The three parties agreed this proposal on
                </label>
                <input id={ids.agreedOn} type="date" aria-label="Agreement date" disabled={!v.editable || !form.agree} max={today} value={form.agreedOn} onChange={(e) => set("agreedOn", e.target.value)} className={cn(field, "w-auto")} />
              </div>
            )}
          </fieldset>
          {v.editable && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" icon={<Save aria-hidden />} disabled={patch === null} loading={write.pending} onClick={() => void save()}>
                Save proposal
              </Button>
              {error !== null ? <p className="text-sm text-critical-ink">{error}</p> : <SavedNote saved={write.saved} error={write.error} />}
            </div>
          )}
        </div>
      </Panel>
      </div>
      <div className="min-w-0 space-y-6">
        <Parties v={v} />
        <OriginCard v={v} />
      </div>
    </div>
  );
}

// ── Scope ────────────────────────────────────────────────────────────────────────

export function ScopeStep({ v }: { v: BuilderView }) {
  const s = v.scope;
  return (
    <div className="space-y-6">
      <Panel title="Retailer and window">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs text-muted">Retailer</dt>
            <dd className="font-medium">{s.partner.name}</dd>
            <dd className="text-xs text-muted">
              {s.formatLabel} · {s.tierLabel}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Claims arrive as</dt>
            <dd className="font-medium">{CLAIM_FORMAT_LABEL[s.partner.claimFormat]}</dd>
            <dd className="text-xs text-muted">Read by Claim Intake</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Window</dt>
            <dd className="font-medium tabular-nums">
              {formatDate(v.promotion.start)} to {formatDate(v.promotion.end)}
            </dd>
            <dd className="text-xs text-muted">
              {s.days} days · {v.proposal.windowName ?? "no seasonal window"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Brand</dt>
            <dd className="font-medium">{v.brandName}</dd>
            <dd className="text-xs text-muted">{v.principalName}</dd>
          </div>
        </dl>
      </Panel>
      <Panel title={`Stores in scope · ${s.storeCount}`} actions={<RulesChip label="From the plan's lines" />}>
        <div className="space-y-4">
          {s.cities.map((c) => (
            <section key={c.city} aria-label={`${c.city}, ${c.stores.length} ${c.stores.length === 1 ? "store" : "stores"}`}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {c.city} · {c.stores.length}
              </h3>
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {c.stores.map((st) => (
                  <li key={st.id} className={cn("rounded-control border px-3 py-2 text-sm", st.needsTarget ? "border-attention/60 bg-attention-soft" : "border-border")}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{st.name}</span>
                      <StatusChip>Tier {st.tier}</StatusChip>
                    </span>
                    <span className="mt-0.5 block text-xs text-muted tabular-nums">
                      {st.storeWeeks !== null ? `${st.storeWeeks} display store-weeks · ` : ""}
                      {st.needsTarget ? <span className="font-medium text-attention-ink">No sell-out target</span> : st.target !== null ? `target ${formatCases(st.target)} cases` : "no display line"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Panel>
      <Panel title={`Promoted SKUs · ${s.skus.length}`} bodyClassName="p-0">
        <DataTable
          caption="Promoted SKUs"
          rows={s.skus}
          rowKey={(x) => x.id}
          columns={[
            {
              key: "sku",
              header: "SKU",
              cell: (x) => (
                <span className="block py-1.5">
                  <span className="block font-medium">{x.name}</span>
                  <span className="block font-mono text-xs text-muted">{x.code}</span>
                </span>
              )
            },
            { key: "mech", header: "Mechanics", cell: (x) => x.mechanics.join(", ") },
            { key: "list", header: "List price a case", align: "end", hideOnMobile: true, cell: (x) => formatAed(x.listPrice, { fils: true }) },
            { key: "cost", header: "Unit cost a case", align: "end", hideOnMobile: true, cell: (x) => formatAed(x.unitCost, { fils: true }) }
          ]}
        />
      </Panel>
      <p className="text-sm text-muted">
        Scope follows the plan&apos;s lines. Change quantities, rates and targets under{" "}
        <Link to={{ search: "?step=lines" }} className="text-primary hover:underline">
          Mechanics &amp; lines
        </Link>
        .
      </p>
    </div>
  );
}

// ── Mechanics & lines ─────────────────────────────────────────────────────────────

const CHANGE_LABEL = { more: "More than last cycle", less: "Less than last cycle", new: "New this cycle", same: "Same as last cycle" } as const;

function Mix({ v }: { v: BuilderView }) {
  const now = useNow();
  const o = v.origin;
  return (
    <Panel title="Mechanic mix">
      <div className="space-y-4">
        {o !== null && (
          <p className="text-sm text-muted tabular-nums">
            <AgentChip name={AGENTS.next_cycle_planner.name} kind="ai+rules" /> drafted this {o.run !== null ? relativeTime(o.run.at, now) : ""} from the {o.sourceName} review
            {o.run !== null && o.run.confidence !== null ? ` · confidence ${formatPct(o.run.confidence)} at the time of the run` : ""}
            {o.run !== null ? ` (${formatDateTime(o.run.at)})` : ""}. Each mechanic keeps the planner&apos;s reason; the amounts are the lines as they stand now.
          </p>
        )}
        <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full border border-border">
          {v.lines.groups.map((g, i) => (
            <span key={g.mechanicId} className={["bg-chart-1", "bg-chart-3", "bg-chart-4", "bg-chart-2", "bg-chart-5"][i % 5]} style={{ width: `${g.share * 100}%` }} />
          ))}
        </div>
        <ul aria-label="Mechanic mix, each with its reason" className="divide-y divide-border rounded-panel border border-border">
          {v.lines.groups.map((g, i) => (
            <li key={g.mechanicId} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 px-3 py-2.5 text-sm">
              <span aria-hidden className={cn("mt-1.5 size-2.5 rounded-[2px]", ["bg-chart-1", "bg-chart-3", "bg-chart-4", "bg-chart-2", "bg-chart-5"][i % 5])} />
              <span className="min-w-0">
                <span className="block font-medium">
                  {g.name} <span className="font-normal text-muted">· {g.lines.length} {g.lines.length === 1 ? "line" : "lines"}</span>
                </span>
                {g.reason !== null && <span className="block text-muted">{g.reason}</span>}
                {g.change !== null && g.lastCycle !== null && (
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <StatusChip tone={g.change === "new" ? "primary" : "neutral"}>{CHANGE_LABEL[g.change]}</StatusChip>
                    {g.change !== "new" && <span className="tabular-nums">{formatAed(g.lastCycle)} in {o?.sourceName}</span>}
                  </span>
                )}
              </span>
              <span className="text-end">
                <span className="block font-semibold tabular-nums">{formatAed(g.spend)}</span>
                <span className="block text-xs text-muted tabular-nums">{formatPct(g.share)} of the plan</span>
                {g.planned !== null && g.planned !== g.spend && <span className="block text-xs text-attention-ink tabular-nums">planner: {formatAed(g.planned)}</span>}
              </span>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
            <span className="font-semibold">Total</span>
            <span className="text-end">
              <span className="block font-semibold tabular-nums">{formatAed(v.lines.total)}</span>
              {v.lines.plannerTotal !== null && v.lines.plannerTotal !== v.lines.total && <span className="block text-xs text-muted tabular-nums">planner drafted {formatAed(v.lines.plannerTotal)}</span>}
            </span>
          </li>
        </ul>
      </div>
    </Panel>
  );
}

function GroupTable({ g, v, edits, setEdit, errors }: { g: MechanicGroup; v: BuilderView; edits: LineEdits; setEdit: (id: string, k: "qty" | "rate" | "target", value: string) => void; errors: Record<string, string> }) {
  const targeted = g.lines.some((r) => r.targeted);
  const value = (r: LineRow, k: "qty" | "rate" | "target") => edits[r.id]?.[k] ?? String(k === "qty" ? r.plannedQty : k === "rate" ? r.unitRate : (r.targetQty ?? ""));
  const input = (r: LineRow, k: "qty" | "rate" | "target", label: string) => (
    <input
      aria-label={`${label} for ${r.item}`}
      inputMode="decimal"
      disabled={!v.editable}
      value={value(r, k)}
      placeholder={k === "target" ? "Set" : undefined}
      onChange={(e) => setEdit(r.id, k, e.target.value)}
      className={cn(cell, errors[r.id] !== undefined && "border-critical", k === "target" && r.needsTarget && edits[r.id]?.target === undefined && "border-attention bg-attention-soft")}
    />
  );
  const columns: Column<LineRow>[] = [
    {
      key: "item",
      header: g.lines[0]?.storeId !== null ? "Store" : g.lines[0]?.skuId !== null ? "SKU" : "Line",
      cell: (r) => (
        <span className="block min-w-36 py-1.5">
          <span className="block font-medium">{r.item}</span>
          <span className="block text-xs text-muted">
            <span className="font-mono">{r.id.slice(r.id.lastIndexOf("-") + 1)}</span> · {r.detail}
          </span>
          {r.foreignBrand && (
            <span className="mt-1 block">
              <StatusChip tone="critical">Brand: {r.brandName}, another principal&apos;s</StatusChip>
            </span>
          )}
        </span>
      )
    },
    ...(g.lines.some((r) => r.lineType !== null)
      ? [
          {
            key: "type",
            header: "Type · tax",
            hideOnMobile: true,
            cell: (r: LineRow) => (
              <span className="block py-1.5 text-xs">
                <span className="block font-medium text-ink">{r.lineTypeLabel}</span>
                <span className="block text-muted tabular-nums">{r.taxRatePct !== null ? `${r.taxRatePct}% tax` : ""}{r.amountInclTax !== null ? ` · ${formatAed(r.amountInclTax)} incl.` : ""}</span>
              </span>
            )
          }
        ]
      : []),
    { key: "qty", header: `${g.qtyUnit.charAt(0).toUpperCase()}${g.qtyUnit.slice(1)}`, align: "end", cell: (r) => input(r, "qty", g.qtyUnit) },
    {
      key: "rate",
      header: `AED per ${g.qtyUnit.replace(/s$/, "").replace(/^free /, "")}`,
      align: "end",
      cell: (r) =>
        r.rateLocked ? (
          <span className="block py-1.5 text-end">
            <span className="block tabular-nums">{formatAed(r.unitRate, { fils: true })}</span>
            <span className="block text-xs text-muted">unit cost, fixed</span>
          </span>
        ) : (
          <span className="block py-1">
            {input(r, "rate", `AED per ${g.qtyUnit.replace(/s$/, "")}`)}
            {r.depth !== null && <span className="block text-xs text-muted tabular-nums">{formatPct(r.depth, 1)} of list</span>}
          </span>
        )
    },
    ...(targeted ? [{ key: "target", header: "Target, cases", align: "end" as const, cell: (r: LineRow) => input(r, "target", "Sell-out target in cases") }] : []),
    { key: "spend", header: "Spend", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.plannedSpend)}</span> }
  ];
  return (
    <section aria-label={`${g.name} lines`} className="space-y-2">
      <h3 className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold">
        <span>
          {g.name} <span className="font-normal text-muted">· {g.lines.length} {g.lines.length === 1 ? "line" : "lines"}</span>
        </span>
        <span className="tabular-nums">{formatAed(g.spend)}</span>
      </h3>
      <div className="rounded-panel border border-border">
        <DataTable caption={`${g.name} lines`} rows={g.lines} rowKey={(r) => r.id} columns={columns} />
      </div>
    </section>
  );
}

export function LinesStep({ v }: { v: BuilderView }) {
  const [edits, setEdits] = useState<LineEdits>({});
  const write = useDraftWrite(v);
  const result = applyLineEdits(v.lines.rows, edits);
  const errors = Object.values(result.errors);
  const dirty = result.changed.length > 0 || errors.length > 0;
  const setEdit = (id: string, k: "qty" | "rate" | "target", value: string) => {
    write.reset();
    setEdits((e) => ({ ...e, [id]: { ...e[id], [k]: value } }));
  };
  const envelopeAfter = v.budget.position.cap > 0 ? (v.budget.after + result.delta) / v.budget.position.cap : 0;
  const save = async () => {
    await write
      .run({ lines: result.inputs })
      .then(() => setEdits({}))
      .catch(() => undefined);
  };
  return (
    <div className="space-y-6">
      <Mix v={v} />
      <Panel title={`Lines · ${v.lines.rows.length}`} actions={<RulesChip label="Spend = quantity × rate" />}>
        <div className="space-y-5">
          <Locked v={v} />
          {v.editable && <p className="text-sm text-muted">Edit a quantity, rate or target, then save. The forecast, the envelope and the bounce check recompute from the saved plan.</p>}
          {v.lines.groups.map((g) => (
            <GroupTable key={g.mechanicId} g={g} v={v} edits={edits} setEdit={setEdit} errors={result.errors} />
          ))}
          {v.editable && (dirty || write.saved !== null || write.error !== null) && (
            <div role="region" aria-label="Unsaved line changes" className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-panel border border-border bg-bg px-3 py-2.5 shadow-popover">
              {dirty ? (
                <>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-medium tabular-nums">{editSummary(result)}</span>
                    <span className="block text-xs text-muted tabular-nums">
                      {errors.length > 0 ? errors[0] : `Envelope with this change: ${formatPct(envelopeAfter, 1)} of ${formatAed(v.budget.position.cap, { compact: true })}`}
                    </span>
                  </span>
                  <Button icon={<Undo2 aria-hidden />} onClick={() => setEdits({})}>
                    Discard
                  </Button>
                  <Button variant="primary" icon={<Save aria-hidden />} disabled={errors.length > 0 || result.changed.length === 0} loading={write.pending} onClick={() => void save()}>
                    Save lines
                  </Button>
                </>
              ) : (
                <SavedNote saved={write.saved} error={write.error} />
              )}
            </div>
          )}
        </div>
      </Panel>
      <LumpSumLine v={v} />
    </div>
  );
}
