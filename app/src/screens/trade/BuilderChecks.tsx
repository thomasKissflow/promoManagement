// The builder's check steps: Forecast & P&L, Budget check, Review & submit. Every number is the engines' at render time;
// the Budget Guardian's stored run is a record, labelled "at the time of the run"; the AI texts are written live from
// the computed facts (final pass) and stored, or show their stored or illustrative text with the reason.
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CircleAlert, CircleCheck, CircleDot, Save, Send, TriangleAlert } from "lucide-react";
import { actorFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDateTime, formatPct, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useNow } from "@/services/clock-context";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { DivergingBars } from "@/ui/charts/DivergingBars";
import { RangeChart } from "@/ui/charts/RangeChart";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote, RouteList } from "../shared/ActivityParts";
import { recordHref } from "../shared/links";
import { ForecastNote, GuardianNote } from "../shared/LiveNotes";
import { SavedNote } from "../shared/SavedNote";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { bannerOf, type BuilderView, type CheckState } from "./builder.logic";
import { fixForm, fixPatch, type FixForm } from "./builderForms.logic";
import { field, useDraftWrite } from "./BuilderPlan";
import { chartCeiling, formatCases, signedPct } from "./reviews.logic";

const promotionLink = (id: string) => recordHref("trade", "promotion", id) ?? pagePath("trade", "promotions");
const whole = (x: number) => formatCases(Math.round(x));
const unit = <span className="text-sm font-normal text-muted"> cases</span>;

// ── Forecast & P&L ────────────────────────────────────────────────────────────────

export function ForecastStep({ v }: { v: BuilderView }) {
  const fv = v.forecast;
  const f = fv.f;
  const x = fv.figures;
  const mechMax = chartCeiling(Math.max(0, ...fv.mechanics.map((m) => m.high)));
  const net = f.incrementalMargin.point - f.spend;
  return (
    <div className="space-y-6">
      <StatStrip
        label="Forecast figures"
        stats={[
          { label: "Baseline", value: <>{x.baseline}{unit}</>, note: `From ${fv.baselineText}` },
          { label: "Incremental", value: <>{x.incLow}–{x.incHigh}{unit}</>, note: `Point ${x.incPoint} cases` },
          { label: "Uplift", value: `${x.upliftLow} to ${x.upliftHigh}`, note: `Point ${x.upliftPoint}` },
          { label: "Volume in the window", value: <>{x.volumeLow}–{x.volumeHigh}{unit}</>, note: `Point ${x.volumePoint} cases` },
          { label: "Margin return", value: x.roi, note: `${x.roiLow} to ${x.roiHigh}` }
        ]}
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Forecast range" actions={<RulesChip label="Forecast engine" />}>
            <div className="space-y-5">
              <RangeChart
                label="Volume in the window: the baseline and the forecast range with this plan, in cases"
                max={fv.chartMax}
                axis={(n) => formatCases(Math.round(n))}
                baseLabel={`Baseline, ${fv.baselineText}`}
                rows={[
                  { key: "base", label: "Without the promotion", note: "Seasonal baseline", base: f.baselineUnits, low: 0, point: 0, high: 0, display: x.baseline },
                  { key: "plan", label: "With this plan", note: "Baseline + incremental", base: f.baselineUnits, low: f.incrementalUnits.low, point: f.incrementalUnits.point, high: f.incrementalUnits.high, display: `${x.volumeLow}–${x.volumeHigh}` }
                ]}
              />
              <section aria-label="What moves the range" className="space-y-2">
                <h3 className="text-sm font-semibold">Drivers</h3>
                <ul className="divide-y divide-border rounded-panel border border-border">
                  {fv.drivers.map((d) => (
                    <li key={d.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {d.label}
                          {d.demo && <StatusChip tone="attention">Demo value</StatusChip>}
                        </span>
                        <span className="block text-xs text-muted">{d.note}</span>
                      </span>
                      <span className="text-end font-semibold tabular-nums">{d.value}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </Panel>
          <Panel title="Incremental by mechanic" actions={<RulesChip label="Learned returns" />}>
            <div className="space-y-4">
              <RangeChart
                label="Incremental cases by mechanic, low to high"
                max={mechMax}
                axis={(n) => formatCases(Math.round(n))}
                rows={fv.mechanics.map((m) => ({
                  key: m.mechanicId,
                  label: m.name,
                  note: m.noEvidence ? "No review on record" : `${formatCases(m.casesPerThousand)} per AED 1,000 · ±${formatPct(m.rangePct)}`,
                  low: m.low,
                  point: m.point,
                  high: m.high,
                  display: m.noEvidence ? "No evidence" : `${whole(m.low)}–${whole(m.high)}`,
                  muted: m.noEvidence
                }))}
              />
              <ul className="space-y-1.5 text-xs text-muted" aria-label="Where each return comes from">
                {fv.mechanics.map((m) => (
                  <li key={m.mechanicId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium text-ink">{m.name}</span>
                    <StatusChip tone={m.noEvidence ? "attention" : "neutral"}>{m.sourceLabel}</StatusChip>
                    <span className="tabular-nums">{formatAed(m.spend)} spend</span>
                    {m.fromNames.length > 0 && <span>· from {m.fromNames.join(", ")}</span>}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">The range is ±20% where the return was measured at the same brand owner and retailer, ±30% at the same brand owner and ±40% across the portfolio. A mechanic with no evidence adds nothing to the forecast until a review measures it.</p>
            </div>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="Pre-event P&L" actions={<RulesChip label="Forecast engine" />}>
            <div className="space-y-4">
              <dl className="divide-y divide-border text-sm">
                {[
                  ["Trade spend", formatAed(f.spend), `${v.lines.rows.length} lines`],
                  ["Incremental revenue", `${formatAed(f.incrementalRevenue.low)} – ${formatAed(f.incrementalRevenue.high)}`, `point ${formatAed(f.incrementalRevenue.point)}`],
                  ["Incremental margin", `${formatAed(f.incrementalMargin.low)} – ${formatAed(f.incrementalMargin.high)}`, `point ${formatAed(f.incrementalMargin.point)}`],
                  ["Margin after spend", formatAed(net), "point forecast"]
                ].map(([k, val, note]) => (
                  <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2">
                    <dt className="text-muted">{k}</dt>
                    <dd className="text-end">
                      <span className="block font-medium tabular-nums">{val}</span>
                      <span className="block text-xs text-muted tabular-nums">{note}</span>
                    </dd>
                  </div>
                ))}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2">
                  <dt className="font-medium">Margin return (ROI)</dt>
                  <dd className="text-end">
                    <span className="block text-md font-semibold tabular-nums">{x.roi}</span>
                    <span className="block text-xs text-muted tabular-nums">
                      {x.roiLow} to {x.roiHigh}
                    </span>
                  </dd>
                </div>
              </dl>
              <DivergingBars
                label="Forecast margin return on a diverging axis"
                axis={(n) => formatPct(n)}
                positiveLabel="Margin return above its cost"
                negativeLabel="Margin return below its cost"
                data={[
                  { key: "low", label: "Forecast low", value: f.roi.low, display: x.roiLow },
                  { key: "point", label: "Forecast point", value: f.roi.point, display: x.roi },
                  { key: "high", label: "Forecast high", value: f.roi.high, display: x.roiHigh },
                  ...(fv.lastCycle !== null ? [{ key: "last", label: fv.lastCycle.name, value: fv.lastCycle.roi, display: signedPct(fv.lastCycle.roi) }] : [])
                ]}
              />
              {fv.lastCycle !== null && <p className="text-xs text-muted">{fv.lastCycle.name}: the margin return it actually made, from its review.</p>}
              <p className="text-sm">
                On margin alone the plan returns less than it costs: each AED 1 of trade spend brings back {formatAed(fv.marginPerAed, { fils: true })} of incremental margin at the point forecast
                {fv.lastCycle !== null ? `, close to what ${fv.lastCycle.name} actually returned` : ""}. Trade support also buys the retailer&apos;s slots and listing; compare mechanics by incremental cases per AED 1,000.
              </p>
            </div>
          </Panel>
          <ForecastNote promotionId={v.promotion.id} promotionName={v.promotion.name} fv={fv} by={actorFor("trade")} />
        </div>
      </div>
    </div>
  );
}

// ── Budget check ──────────────────────────────────────────────────────────────────

export function BudgetStep({ v }: { v: BuilderView }) {
  const now = useNow();
  const b = v.budget;
  const pos = b.position;
  const plan = v.promotion.plannedSpend;
  const p = b.proposal;
  const tone = b.tone === "critical" ? "critical" : b.tone === "attention" ? "attention" : "neutral";
  const policy = b.guardian.policyApplied;
  return (
    <div className="space-y-6">
      <Panel title={`${b.envelopeName} with this plan`} actions={<RulesChip label="Envelope engine" />}>
        <div className="space-y-4">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-lg font-semibold tabular-nums">
              {formatAed(b.before)} → {formatAed(b.after)}
            </span>
            <span className="text-sm text-muted tabular-nums">of {formatAed(pos.cap)}</span>
            <StatusChip tone={tone} className="tabular-nums">
              {b.pct} {b.tone === "normal" ? "used" : b.tone === "attention" ? "· attention" : "· over the cap"}
            </StatusChip>
          </p>
          <EnvelopeBar label={b.committedByPlan ? "Committed, including this plan" : "Committed, and this plan in preview"} figures={{ cap: pos.cap, settled: pos.settled, claimed: pos.claimed, committed: b.before, preview: plan }} />
          <p className="text-sm text-muted">
            {b.committedByPlan
              ? `The plan was submitted, so its ${formatAed(plan)} now counts as committed.`
              : `Nothing drafts outside an envelope: the ${formatAed(plan)} of this plan is shown in preview; it commits when you submit.`}{" "}
            {formatAed(pos.availableWithPreview)} would stay available.
          </p>
          <details className="group rounded-panel border border-border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Already committed on this envelope · {b.others.length} promotions</summary>
            <ul className="divide-y divide-border border-t border-border text-sm">
              {b.others.map((o) => (
                <li key={o.id}>
                  <Link to={promotionLink(o.id)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2 hover:bg-surface">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{o.name}</span>
                      <span className="block truncate text-xs text-muted">
                        <span className="font-mono">{o.id}</span> · {o.partnerName} · {o.status}
                      </span>
                    </span>
                    <span className="tabular-nums">{formatAed(o.spend)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </Panel>

      <Panel title="Budget Guardian" actions={<AgentChip name={AGENTS.budget_guardian.name} kind="ai+rules" />}>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section aria-label="Checked now" className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Checked now</h3>
              <RulesChip label="Guardian rules, live" />
            </div>
            <div className={cn("flex gap-2 rounded-panel border p-3 text-sm", b.guardian.action === "none" ? "border-border" : b.guardian.action === "hold" ? "border-critical/40 bg-critical-soft" : "border-attention/50 bg-attention-soft")}>
              {b.guardian.action === "none" ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-proof" aria-hidden /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-attention-ink" aria-hidden />}
              <span>
                <span className="block font-medium">{b.guardian.action === "hold" ? "Held" : b.guardian.action === "warn" ? "Warning" : "No action"}</span>
                {b.guardian.reasons.map((r) => (
                  <span key={r} className="block">
                    {r}
                  </span>
                ))}
              </span>
            </div>
            {p !== null && (
              <div className="space-y-3 rounded-panel border border-border p-3">
                <p className="text-sm">
                  <span className="block text-xs text-muted">Proposed reallocation</span>
                  <span className="block text-md font-semibold tabular-nums">
                    Move {formatAed(p.amount)} from <span className="font-mono text-sm">{p.lineId}</span>
                  </span>
                  <span className="block text-muted">
                    {p.lineNote ?? p.mechanicName} · {p.partnerName} · {p.promotionName} ·{" "}
                    <Link to={promotionLink(p.promotionId)} className="font-mono text-xs text-primary hover:underline">
                      {p.promotionId}
                    </Link>
                  </span>
                </p>
                <ul className="space-y-1 text-xs text-muted">
                  <li>{p.unproven ? `Ranked first: ${p.mechanicName.toLowerCase()} has never been measured for this brand owner at ${bannerOf(p.partnerName)}, and the line is unspent and not started.` : "Ranked first: the lowest measured return of the unspent lines on this envelope."}</li>
                  <li className="tabular-nums">
                    {formatAed(p.lineSpend)} on the line; at most {formatPct(Number(policy.maxLineCutShare ?? 0.6))} of a line moves, rounded to AED 10,000.
                  </li>
                </ul>
                <EnvelopeBar label="After the move" figures={{ cap: pos.cap, settled: pos.settled, claimed: pos.claimed, committed: b.before - p.amount, preview: plan }} />
                <p className="text-sm font-medium tabular-nums">
                  {formatAed(p.committedAfter)} of {formatAed(pos.cap)}: {p.afterPct}, {p.below}.
                </p>
              </div>
            )}
            <p className="text-xs text-muted">Moving support between promotions is Commercial Finance&apos;s decision on Funds control; the builder shows the proposal and does not apply it.</p>
          </section>

          <section aria-label="Agent record" className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Agent record · at the time of the run</h3>
              {b.stored !== null && p !== null && (
                <StatusChip tone={b.stored.agrees ? "proof" : "attention"} icon={b.stored.agrees ? <Check aria-hidden /> : <CircleAlert aria-hidden />}>
                  {b.stored.agrees ? "Live check agrees" : "Plan changed since the run"}
                </StatusChip>
              )}
            </div>
            {b.stored === null ? (
              <p className="text-sm text-muted">The Budget Guardian has not run on this draft yet.</p>
            ) : (
              <div className="space-y-3 rounded-panel border border-border p-3 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 text-muted tabular-nums">
                  <span className="font-mono text-xs text-ink">{b.stored.run.id}</span>
                  <span>
                    {formatDateTime(b.stored.run.at)} · {relativeTime(b.stored.run.at, now)}
                  </span>
                </p>
                <ul className="space-y-1" aria-label="What the Guardian did">
                  {b.stored.run.actions.map((a) => (
                    <li key={a} className="flex gap-2">
                      <CircleDot className="mt-1 size-3 shrink-0 text-muted" aria-hidden />
                      {a}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted">
                  {b.stored.run.outcome === "escalated" && b.stored.run.escalatedTo === "finance" ? "Escalated to Commercial Finance. " : ""}
                  Policy at the time: warn at {formatPct(Number(b.stored.run.policyApplied.warnPct ?? 0.9))}, hold above {formatPct(Number(b.stored.run.policyApplied.holdPct ?? 1))}, at most {formatPct(Number(b.stored.run.policyApplied.maxLineCutShare ?? 0.6))} of a line.
                </p>
                {!b.stored.agrees && p !== null && <p className="text-xs text-attention-ink">The run proposed {b.stored.amount !== null ? formatAed(b.stored.amount) : "a move"} from {b.stored.lineId ?? "a line"}; the live check now proposes {formatAed(p.amount)} from {p.lineId}.</p>}
              </div>
            )}
            <GuardianNote
              promotionId={v.promotion.id}
              stored={b.note}
              by={actorFor("trade")}
              facts={p === null ? null : { planName: v.promotion.name, pctWithPlan: b.pct, reasons: b.guardian.reasons, maxLineCutShare: Number(policy.maxLineCutShare ?? 0.6), proposal: p }}
            />
          </section>
        </div>
      </Panel>
    </div>
  );
}

// ── Review & submit ───────────────────────────────────────────────────────────────

const CHECK_CHIP: Record<CheckState, { tone: "proof" | "critical" | "attention"; label: string }> = {
  pass: { tone: "proof", label: "Passes" },
  blocking: { tone: "critical", label: "Blocking" },
  advisory: { tone: "attention", label: "Advisory" }
};

function Checklist({ v }: { v: BuilderView }) {
  const r = v.review;
  return (
    <Panel title="Bounce check" actions={<RulesChip label="Bounce predictor · Rules" />}>
      <div className="space-y-3">
        <p className={cn("text-sm font-medium", r.blocking > 0 && !r.submitted ? "text-critical-ink" : "text-proof")}>
          {r.submitted
            ? "Submitted with no blocking issue."
            : r.blocking > 0
              ? `${r.blocking} blocking ${r.blocking === 1 ? "issue" : "issues"} would get this plan sent back${r.advisory > 0 ? `; ${r.advisory} advisory` : ""}.`
              : `Nothing would get it sent back${r.advisory > 0 ? `; ${r.advisory} advisory ${r.advisory === 1 ? "note" : "notes"}` : ""}. Ready to submit.`}
        </p>
        <ul aria-label="Bounce checklist" className="divide-y divide-border rounded-panel border border-border">
          {r.checks.map((c) => (
            <li key={c.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 px-3 py-2.5 text-sm">
              {c.state === "pass" ? <CircleCheck className="mt-0.5 size-4 text-proof" aria-hidden /> : c.state === "blocking" ? <CircleAlert className="mt-0.5 size-4 text-critical-ink" aria-hidden /> : <TriangleAlert className="mt-0.5 size-4 text-attention-ink" aria-hidden />}
              <span className="min-w-0">
                <span className="block font-medium">{c.label}</span>
                {c.detail !== "" && <span className="block text-xs text-muted">{c.detail}</span>}
              </span>
              <StatusChip tone={CHECK_CHIP[c.state].tone}>{CHECK_CHIP[c.state].label}</StatusChip>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function Fixes({ v, today }: { v: BuilderView; today: string }) {
  const r = v.review;
  const ids = { agreed: useId(), commitment: useId() };
  const [form, setForm] = useState<FixForm>(() => fixForm(v, today));
  const write = useDraftWrite(v);
  const { patch, errors } = fixPatch(v, form, today);
  if (!v.editable) return null;
  const retag = r.activity?.retag ?? [];
  if (r.targets.length === 0 && !r.agreementMissing && !r.commitmentMissing && retag.length === 0) return write.saved !== null ? <SavedNote saved={write.saved} error={null} /> : null;
  const banner = bannerOf(v.partnerName);
  return (
    <Panel title="Fix in place">
      <div className="space-y-4 text-sm">
        {r.targets.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="font-medium">Sell-out targets for the display stores</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {r.targets.map((t) => (
                <label key={t.storeId} className="space-y-1">
                  <span className="block text-muted">
                    {t.storeName} · tier {t.tier}, cases
                  </span>
                  <input
                    inputMode="numeric"
                    aria-label={`Sell-out target for ${t.storeName}, cases`}
                    value={form.targets[t.storeId] ?? ""}
                    placeholder={t.suggestion !== null ? `e.g. ${t.suggestion.qty}` : "Cases"}
                    onChange={(e) => setForm((f) => ({ ...f, targets: { ...f.targets, [t.storeId]: e.target.value } }))}
                    className={field}
                  />
                  {t.suggestion !== null && (
                    <span className="block text-xs text-muted tabular-nums">
                      {t.suggestion.fromName} target here: {formatCases(t.suggestion.qty)} cases
                    </span>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {retag.length > 0 && (
          <section aria-label="Brands on the lines" className="space-y-1">
            <h3 className="font-medium">Brands on the lines</h3>
            <ul className="space-y-1">
              {retag.map((x) => (
                <li key={x.lineId}>
                  Line {x.lineNo} carries {x.brandName}, another principal&apos;s brand. Saving the fixes re-tags it with {x.toBrandName}.
                </li>
              ))}
            </ul>
          </section>
        )}
        {r.agreementMissing && (
          <div className="space-y-1">
            <label htmlFor={ids.agreed} className="block font-medium">
              Three-party agreement date
            </label>
            <input id={ids.agreed} type="date" max={today} value={form.agreedOn} onChange={(e) => setForm((f) => ({ ...f, agreedOn: e.target.value }))} className={cn(field, "sm:max-w-xs")} />
            <span className="block text-xs text-muted">The day Crescent Bay, {v.principalName} and {v.partnerName} agreed the proposal.</span>
          </div>
        )}
        {r.commitmentMissing && (
          <div className="space-y-1">
            <label htmlFor={ids.commitment} className="block font-medium">
              {banner}&apos;s commitment <span className="font-normal text-muted">(advisory)</span>
            </label>
            <input id={ids.commitment} value={form.commitment} placeholder="Slots or quantities, e.g. 14 gondola ends from week 1" onChange={(e) => setForm((f) => ({ ...f, commitment: e.target.value }))} className={field} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={<Save aria-hidden />} disabled={patch === null} loading={write.pending} onClick={() => void write.run(patch ?? {}).catch(() => undefined)}>
            Save fixes
          </Button>
          {errors.length > 0 ? <p className="text-critical-ink">{errors[0]}</p> : <SavedNote saved={write.saved} error={write.error} />}
        </div>
      </div>
    </Panel>
  );
}

function ActivityRoute({ v }: { v: BuilderView }) {
  const a = v.review.activity;
  if (a === null) return null;
  const preview = a.route.source === "preview";
  return (
    <Panel title={preview ? "Who will approve" : "Where it is now"} actions={<RulesChip label={`Routing engine${a.route.preset !== "" ? ` · ${a.route.preset}` : ""}`} />}>
      <div className="space-y-3">
        {preview && <p className="text-sm text-muted">Routed live from the approval rules and the approver directory, as if you submitted now. Submit freezes it as the routing of record; every approval re-checks it.</p>}
        {a.route.blocked && (
          <div role="alert" className="rounded-panel border border-critical/40 bg-critical-soft p-3 text-sm text-critical-ink">
            <p className="font-medium">Routing blocks the submit</p>
            {a.route.blockReasons.map((x) => (
              <p key={x}>{x}</p>
            ))}
            <p className="mt-1 text-xs">Admin is alerted at submit; a directory row or a fallback position in Configuration fixes it.</p>
          </div>
        )}
        <RouteList route={a.route} />
        {a.route.warnings.map((x) => (
          <p key={x} className="text-xs text-attention-ink">
            {x}
          </p>
        ))}
      </div>
    </Panel>
  );
}

function Route({ v }: { v: BuilderView }) {
  const r = v.review;
  if (r.activity !== null) return <ActivityRoute v={v} />;
  return (
    <Panel title={r.submitted ? "Where it is now" : "What happens when you submit"} actions={<RulesChip label="Authority matrix" />}>
      <ol aria-label="Approval route" className="space-y-0">
        {r.route.map((s, i) => (
          <li key={s.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
            <span className="flex flex-col items-center">
              <span
                aria-hidden
                className={cn(
                  "grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums",
                  s.state === "done" ? "bg-proof text-on-primary" : s.state === "current" ? "bg-primary text-on-primary ring-4 ring-primary-soft" : "bg-surface text-muted ring-1 ring-border"
                )}
              >
                {s.state === "done" ? <Check className="size-3.5" /> : i + 1}
              </span>
              {i < r.route.length - 1 && <span aria-hidden className="my-1 w-px flex-1 bg-border" />}
            </span>
            <span className="min-w-0 pb-4 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{s.label}</span>
                {s.state === "current" && <StatusChip tone="primary">{s.key === "submit" ? "You are here" : "Now"}</StatusChip>}
                {s.state === "done" && <StatusChip tone="proof">Done</StatusChip>}
              </span>
              <span className="block">
                {s.person}
                {s.key !== "publish" && <span className="text-muted"> · {s.role}</span>}
              </span>
              <span className="block text-xs text-muted">{s.why}</span>
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Submit on the new spine: routing runs in this session, fills the approver fields and freezes the routing of record. */
function ActivitySubmit({ v }: { v: BuilderView }) {
  const r = v.review;
  const a = r.activity;
  const write = useWrite((s, byPersonId: string) => s.tradeActivities.submit(v.promotion.id, { byPersonId }));
  const raise = useWrite((s, _: void) => s.config.logNotifications(v.review.activity?.blockedNotices ?? [], actorFor("trade")));
  if (a === null) return null;
  const route = a.route;
  if (r.submitted) {
    const now = route.steps.find((s) => s.state === "current");
    const after = route.steps.filter((s) => s.state === "next" && s.key !== "approved");
    return (
      <section aria-label="Submitted" className="space-y-2 rounded-panel border border-proof/30 bg-proof-soft p-4 text-sm">
        <p className="flex items-center gap-2 text-md font-semibold text-proof">
          <CircleCheck className="size-5" aria-hidden /> Sent to {now?.label.toLowerCase() ?? "approval"}
        </p>
        <p>
          {v.promotion.name} is routed at {formatAed(v.promotion.plannedSpend)}, committed to {v.envelopeName}. {now !== undefined ? `${now.who} decides ${now.label.toLowerCase()}` : ""}
          {after.length > 0 ? `, then ${after.map((s) => `${s.who} (${s.label === "Principal approval" ? `principal approval for ${s.role}` : s.role})`).join(", ")}` : ""}.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink to={promotionLink(v.promotion.id)}>Open in Promotion 360</ButtonLink>
          <SavedNote saved={write.saved} error={null} />
        </div>
      </section>
    );
  }
  const first = route.steps.find((s) => s.key !== "submit");
  return (
    <section aria-label="Submit" className="space-y-2 rounded-panel border border-border p-4">
      <ActingAsNote acting={a.acting} />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={<Send aria-hidden />} disabled={!r.canSubmit || !v.editable || a.acting === null} loading={write.pending} onClick={() => a.acting !== null && void write.run(a.acting.personId).catch(() => undefined)}>
          Submit · {formatAed(v.promotion.plannedSpend)}
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
      <p className="text-sm text-muted">
        {route.blocked
          ? "Routing blocks the submit: no approver is found for a required level."
          : r.canSubmit
            ? `Submitting commits ${formatAed(v.promotion.plannedSpend)} to ${v.envelopeName} and sends it to ${first?.label.toLowerCase() ?? "approval"} (${first?.who ?? ""}).`
            : `Fix the ${r.blocking} blocking ${r.blocking === 1 ? "issue" : "issues"} first: the bounce check says it would be sent back.`}
      </p>
      {route.blocked && a.blockedNotices.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={raise.saved !== null} loading={raise.pending} onClick={() => void raise.run(undefined).catch(() => undefined)}>
            Alert Admin to the routing gap
          </Button>
          <SavedNote saved={raise.saved} error={raise.error} />
        </div>
      )}
    </section>
  );
}

function Submit({ v }: { v: BuilderView }) {
  const r = v.review;
  const write = useWrite((s, _: void) => s.promotions.submit(v.promotion.id, actorFor("trade")));
  if (r.activity !== null) return <ActivitySubmit v={v} />;
  if (r.submitted) {
    const funds = r.route.find((s) => s.key === "funds");
    const authority = r.route.find((s) => s.key === "authority");
    return (
      <section aria-label="Submitted" className="space-y-2 rounded-panel border border-proof/30 bg-proof-soft p-4 text-sm">
        <p className="flex items-center gap-2 text-md font-semibold text-proof">
          <CircleCheck className="size-5" aria-hidden /> Sent to funds approval
        </p>
        <p>
          {v.promotion.name} is {v.statusLabel.toLowerCase()} at {formatAed(v.promotion.plannedSpend)}, committed to {v.envelopeName}. {funds?.person ?? "Commercial Finance"} decides the funds step
          {authority !== undefined ? `, then ${authority.person} at authority level ${r.authority.requiredLevel}, ${r.authority.approverTitle ?? "General Manager"}: ${authority.why.replace(/, so .*$/, "")}` : ""}.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink to={promotionLink(v.promotion.id)}>Open in Promotion 360</ButtonLink>
          <SavedNote saved={write.saved} error={null} />
        </div>
      </section>
    );
  }
  return (
    <section aria-label="Submit" className="space-y-2 rounded-panel border border-border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={<Send aria-hidden />} disabled={!r.canSubmit || !v.editable} loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
          Submit for funds approval · {formatAed(v.promotion.plannedSpend)}
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
      <p className="text-sm text-muted">{r.canSubmit ? `Submitting commits ${formatAed(v.promotion.plannedSpend)} to ${v.envelopeName} and sends the plan to Commercial Finance.` : `Fix the ${r.blocking} blocking ${r.blocking === 1 ? "issue" : "issues"} first: the bounce check says it would be sent back.`}</p>
    </section>
  );
}

export function ReviewStep({ v, asOf }: { v: BuilderView; asOf: string }) {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-12">
      <div className="min-w-0 space-y-6 xl:col-span-7">
        <Checklist v={v} />
        <Fixes v={v} today={asOf.slice(0, 10)} />
        <Submit v={v} />
      </div>
      <div className="min-w-0 xl:col-span-5">
        <Route v={v} />
      </div>
    </div>
  );
}
