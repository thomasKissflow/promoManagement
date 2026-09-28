import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ClipboardCheck, Lock } from "lucide-react";
import { actorFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { ButtonLink } from "@/ui/ButtonLink";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { envelopeSegments, type EnvelopeSegmentKey } from "@/ui/signature/geometry";
import { BAND_TONE, ENVELOPE_TONE, GuardianCompare, PromotionRef } from "../shared/ApprovalParts";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { FUNDS_KEYS, fundsView, type EnvelopeRow, type FundsView, type GuardianAlert } from "./funds.logic";

const decisionLink = (id: string) => recordHref("finance", "decision", id) ?? pagePath("finance", "approvals");

const FILL: Record<EnvelopeSegmentKey, string> = {
  settled: "bg-ink",
  claimed: "bg-ink/55",
  committed: "bg-primary",
  preview: "bg-[repeating-linear-gradient(135deg,var(--primary)_0_4px,var(--primary-soft)_4px_8px)]",
  available: "bg-surface"
};
const LEGEND: Array<[EnvelopeSegmentKey, string]> = [
  ["settled", "Settled"],
  ["claimed", "Claimed"],
  ["committed", "Committed"],
  ["preview", "In drafts"],
  ["available", "Available"]
];

/** The envelope bar in a table row: the same segments as EnvelopeBar, the drafts in progress hatched. */
function EnvelopeMeter({ r }: { r: EnvelopeRow }) {
  const { segments } = envelopeSegments({ cap: r.position.cap, settled: r.position.settled, claimed: r.position.claimed, committed: r.position.committed, preview: r.pipeline });
  return (
    <span className="flex h-2.5 overflow-hidden rounded-full border border-border" role="img" aria-label={`${r.shortName}: ${segments.filter((s) => s.value > 0).map((s) => `${LEGEND.find(([k]) => k === s.key)?.[1]} ${formatAed(s.value, { compact: true })}`).join(", ")}`}>
      {segments.map((s) => (s.share > 0 ? <span key={s.key} className={FILL[s.key]} style={{ width: `${s.share * 100}%` }} /> : null))}
    </span>
  );
}

const COLS = "lg:grid-cols-[minmax(0,1.35fr)_repeat(5,minmax(0,0.7fr))_minmax(0,1.5fr)]";

function Figure({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="min-w-0 lg:text-end">
      <dt className="text-xs text-muted lg:sr-only">{label}</dt>
      <dd className="whitespace-nowrap font-medium tabular-nums">{formatAed(value, { compact: true })}</dd>
      {note !== undefined && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  );
}

function EnvelopeTable({ v }: { v: FundsView }) {
  return (
    <div className="space-y-3">
      <ul aria-label="Envelope bar key" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {LEGEND.map(([k, label]) => (
          <li key={k} className="flex items-center gap-1.5">
            <span className={cn("inline-block size-2 rounded-[2px] border border-border", FILL[k])} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
      <div className="rounded-panel border border-border">
        <div aria-hidden className={cn("hidden gap-x-4 border-b border-border px-3 py-2 text-xs font-medium text-muted lg:grid", COLS)}>
          <span>Envelope</span>
          <span className="text-end">Cap</span>
          <span className="text-end">Committed</span>
          <span className="text-end">Claimed</span>
          <span className="text-end">Settled</span>
          <span className="text-end">Available</span>
          <span>Position</span>
        </div>
        {v.groups.map((g) => (
          <section key={g.principalId} aria-label={g.name}>
            <h3 className="border-b border-border bg-surface px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{g.name}</h3>
            <ul>
              {g.rows.map((r) => (
                <li key={r.id} aria-label={`${r.shortName}, ${r.periodText}`} className={cn("border-b border-border px-3 py-2.5 last:border-b-0", r.atRisk && "bg-attention-soft/45")}>
                  <dl className={cn("grid grid-cols-3 items-center gap-x-4 gap-y-2 text-sm lg:grid", COLS)}>
                    <div className="col-span-3 min-w-0 lg:col-span-1">
                      <dt className="sr-only">Envelope</dt>
                      <dd className="truncate font-medium">{r.shortName}</dd>
                      <dd className="truncate text-xs text-muted">{r.periodText}</dd>
                    </div>
                    <Figure label="Cap" value={r.position.cap} />
                    <Figure label="Committed" value={r.position.committed} note={r.awaitingApproval > 0 ? `${formatAed(r.awaitingApproval, { compact: true })} pending` : undefined} />
                    <Figure label="Claimed" value={r.position.claimed} />
                    <Figure label="Settled" value={r.position.settled} />
                    <Figure label="Available" value={r.position.available} />
                    <div className="col-span-3 min-w-0 space-y-1.5 lg:col-span-1">
                      <dt className="sr-only">Position</dt>
                      <dd>
                        <EnvelopeMeter r={r} />
                      </dd>
                      <dd className="flex flex-wrap items-center gap-1.5 text-xs">
                        <StatusChip tone={ENVELOPE_TONE[r.position.tone]} className="tabular-nums">
                          {r.pct} committed
                        </StatusChip>
                        {r.pipeline > 0 && (
                          <StatusChip tone={ENVELOPE_TONE[r.tone]} className="tabular-nums">
                            {r.pctWithPipeline} with drafts
                          </StatusChip>
                        )}
                      </dd>
                    </div>
                  </dl>
                  <details className="group mt-1.5">
                    <summary className="cursor-pointer text-xs text-primary hover:underline">
                      {r.promotions.length} promotions on it{r.pipelineCount > 0 ? ` · ${r.pipelineCount} in drafts (${formatAed(r.pipeline, { compact: true })})` : ""}
                    </summary>
                    <ul className="mt-1.5 divide-y divide-border rounded-panel border border-border bg-bg text-sm">
                      {r.promotions.map((p) => (
                        <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-1.5">
                          <span className="min-w-0">
                            <span className="block truncate">{p.name}</span>
                            <span className="block truncate text-xs text-muted">
                              <PromotionRef role="finance" id={p.id} /> · {p.partnerName} · {p.status}
                              {p.committing ? "" : " · not committed yet"}
                            </span>
                          </span>
                          <span className="tabular-nums">{formatAed(p.spend)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="text-xs text-muted">Committed counts approved plans and plans pending approval (they hold their envelope while they wait). Drafts in progress are shown hatched: they commit when submitted.</p>
    </div>
  );
}

function Awaiting({ v }: { v: FundsView }) {
  if (v.awaiting.items.length === 0) return <EmptyState icon={<ClipboardCheck />} title="Nothing waits on the funds step" body="Submitted promotions appear here with their envelope impact and funds risk." />;
  return (
    <div className="space-y-3">
      <ul aria-label="Awaiting your funds approval" className="divide-y divide-border rounded-panel border border-border">
        {v.awaiting.items.map((i) => (
          <li key={i.id}>
            <Link to={decisionLink(i.id)} className="block space-y-1.5 px-3 py-2.5 hover:bg-surface">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{i.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatAed(i.amount)}</span>
              </span>
              <span className="block truncate text-xs text-muted">
                <span className="font-mono">{i.id}</span> · {i.partnerName}
              </span>
              <span className="flex flex-wrap gap-1.5">
                <StatusChip tone={ENVELOPE_TONE[i.envelopeTone]} className="tabular-nums">
                  {i.envelopePct} of {i.envelopeShort}
                </StatusChip>
                <StatusChip tone={BAND_TONE[i.riskBand]} className="tabular-nums">
                  Risk {i.riskScore} · {i.riskLabel}
                </StatusChip>
                <StatusChip>Next: {i.next}</StatusChip>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ButtonLink to={pagePath("finance", "approvals")} icon={<ArrowRight />}>
        Open funds approvals
      </ButtonLink>
    </div>
  );
}

/** Each envelope's share of its cap with the drafts in progress, on a 0–100% track with the 90% warning line. */
function UsedWithDrafts({ v }: { v: FundsView }) {
  const rows = v.groups.flatMap((g) => g.rows).sort((a, b) => b.withPipeline - a.withPipeline || a.id.localeCompare(b.id));
  return (
    <div className="space-y-3">
      <ul aria-label="Envelope used with drafts in progress" className="space-y-2.5">
        {rows.map((r) => {
          const left = r.position.cap - r.position.committed - r.pipeline;
          return (
            <li key={r.id} className="text-sm">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{r.shortName}</span>
                <span className="shrink-0 tabular-nums">
                  <span className="font-medium">{r.pctWithPipeline}</span> <span className="text-muted">· {formatAed(left, { compact: true })} left</span>
                </span>
              </span>
              <span aria-hidden className="relative mt-1 block h-2 rounded-full bg-surface">
                <span className={cn("block h-full rounded-full", r.atRisk ? "bg-attention" : "bg-chart-1")} style={{ width: `${Math.min(1, r.withPipeline) * 100}%` }} />
                <span className="absolute -top-0.5 h-3 w-px bg-ink/60" style={{ insetInlineStart: "90%" }} />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">Committed plus drafts in progress, as a share of each cap. The line marks {formatPct(0.9)}, where the Budget Guardian starts to warn.</p>
    </div>
  );
}

function Alert({ a }: { a: GuardianAlert }) {
  const t = a.trigger;
  const e = a.envelope;
  return (
    <article aria-label={`Guardian alert: ${e.shortName}`} className="rounded-panel border border-border">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-border bg-surface px-3 py-2.5">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {e.shortName}
            <StatusChip tone={ENVELOPE_TONE[e.tone]} className="tabular-nums">
              {e.pct} committed → {e.pctWithPipeline} with drafts
            </StatusChip>
          </p>
          {t !== null && (
            <p className="text-sm text-muted">
              {t.promotion.name} · <PromotionRef role="finance" id={t.promotion.id} /> · {t.partnerName} · {t.statusLabel}, {t.ownerName} · {formatAed(t.promotion.plannedSpend)} · takes it to {t.pct}
            </p>
          )}
        </div>
        {t !== null &&
          (t.awaitingFunds ? (
            <ButtonLink to={decisionLink(t.promotion.id)} variant="primary" icon={<ArrowRight />}>
              Decide the funds step
            </ButtonLink>
          ) : (
            <span className="text-xs text-muted">{t.step}</span>
          ))}
      </header>
      <div className="space-y-3 p-3">
        {a.guardian !== null && t !== null ? <GuardianCompare g={a.guardian} role="finance" planName={t.promotion.name} promotionId={t.promotion.id} by={actorFor("finance")} /> : <p className="text-sm text-muted">No plan is being built or waiting on this envelope: the approved plans alone take it to {e.pct}. The Budget Guardian checks the next draft that lands on it.</p>}
        {a.guardian?.proposal?.sourceLocked === true && (
          <p className="flex gap-2 text-xs text-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {a.guardian.proposal.promotionName} is approved, so its plan is locked: moving the {formatAed(a.guardian.proposal.amount)} needs an authorised revision of that plan, which this POC leaves out. The draft can still be trimmed in the builder to fit.
          </p>
        )}
      </div>
    </article>
  );
}

/** Commercial Finance's landing (Act 7): is every brand owner's envelope under control, and what waits on the funds step. */
export default function FundsControl() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(FUNDS_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : fundsView(slice.data, asOf)), [slice.data, asOf]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="Funds control" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="Are we committing within what brand owners granted?"
            meta={`Every envelope by brand owner and period, computed from the records as of ${formatDateTime(asOf)}, Dubai time`}
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <RulesChip label="Positions computed by rules" />
              </>
            }
            actions={
              <ButtonLink to={pagePath("finance", "approvals")} variant="primary" icon={<ClipboardCheck />}>
                Funds approvals · {v.awaiting.items.length}
              </ButtonLink>
            }
          />
          <StatStrip
            label="Funds position"
            stats={[
              { label: "Total envelope", value: formatAed(v.totals.cap, { compact: true }), note: `${v.totals.envelopes} envelopes · ${v.totals.principals} brand owners` },
              { label: "Committed", value: formatPct(v.totals.committedShare, 1), note: `${formatAed(v.totals.committed, { compact: true })} incl. pending` },
              { label: "Available", value: formatAed(v.totals.available, { compact: true }), note: v.totals.pipeline > 0 ? `${formatAed(v.totals.pipeline, { compact: true })} more in drafts` : "No drafts in progress" },
              { label: "At-risk envelopes", value: v.atRisk.length, note: v.atRisk.length === 0 ? "All below 90% with drafts" : `Highest: ${v.atRisk[0].shortName} ${v.atRisk[0].pctWithPipeline}` },
              { label: "Awaiting your funds approval", value: v.awaiting.items.length, note: `${formatAed(v.awaiting.value)} requested`, to: pagePath("finance", "approvals") }
            ]}
          />
          <Panel title="Envelopes by brand owner and period" actions={<RulesChip label="Envelope engine" />}>
            <EnvelopeTable v={v} />
          </Panel>
          <div className="grid items-start gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <Panel title="Awaiting your funds approval">
                <Awaiting v={v} />
              </Panel>
            </div>
            <div className="min-w-0 lg:col-span-5">
              <Panel title="Used with drafts in progress">
                <UsedWithDrafts v={v} />
              </Panel>
            </div>
          </div>
          <Panel title="Budget Guardian · alerts and proposed reallocations" actions={<AgentChip name={AGENTS.budget_guardian.name} kind="ai+rules" />}>
            {v.alerts.length === 0 ? (
              <EmptyState title="No envelope at risk" body="The Budget Guardian warns from 90% of a cap, holds new drafts above 100% and proposes where to move support from." />
            ) : (
              <div className="space-y-4">
                {v.alerts.map((a) => (
                  <Alert key={a.envelope.id} a={a} />
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}
    </Loaded>
  );
}
