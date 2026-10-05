import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CalendarRange, CircleCheck, FileText, Undo2 } from "lucide-react";
import { actorFor } from "@/app/identity";
import { pagePath, recordPath } from "@/app/roles";
import { AGENTS, type AgentRun } from "@/domain/types";
import { formatAed, formatDate, formatDateTime, formatDays, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { cn } from "@/lib/cn";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ProofMark } from "../shared/ProofMark";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { windowLabel } from "./calendar.logic";
import { WORKSPACE_KEYS, workspaceView, type AgentDraft, type InMarket, type StageCount, type WorkspaceView } from "./workspace.logic";
import { PlannerRationale } from "../shared/PlannerRationale";

const promotionLink = (id: string) => recordHref("trade", "promotion", id) ?? pagePath("trade", "promotions");
const reviewLink = (id: string) => recordHref("trade", "review", id) ?? pagePath("trade", "reviews");
const draftLink = (id: string) => recordHref("trade", "draft", id) ?? promotionLink(id);
const agentKind = (r: AgentRun) => (AGENTS[r.agent].tag === "Rules" ? "rules" : "ai+rules");
const STATUS_TONE: Record<string, Tone> = { "Sent back": "critical", "Awaiting funds": "attention", "Awaiting authority": "attention", Draft: "neutral", Approved: "proof", Closed: "neutral" };

function SectionTitle({ children, count }: { children: string; count: number }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold">
      {children}
      <span className="rounded-[4px] bg-surface px-1.5 text-xs font-medium tabular-nums text-muted">{count}</span>
    </h3>
  );
}

function DraftCard({ d }: { d: AgentDraft }) {
  const now = useNow();
  const p = d.promotion;
  const total = d.mix.reduce((a, m) => a + m.plannedSpend, 0);
  return (
    <article aria-label={`Agent draft: ${p.name}`} className="rounded-panel border border-border">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-surface px-3 py-2 text-sm">
        <AgentChip name={AGENTS.next_cycle_planner.name} kind="ai+rules" />
        {d.run !== null && (
          <span className="text-muted">
            drafted {relativeTime(d.run.at, now)} from the {d.sourceName} review
            {d.run.confidence !== null && <> · confidence {formatPct(d.run.confidence)} at the time of the run</>}
          </span>
        )}
      </header>
      <div className="space-y-4 p-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className="text-md font-semibold">
              {p.name} <span className="font-mono text-sm font-normal text-muted">{p.id}</span>
            </p>
            <p className="text-sm text-muted">
              {d.brandName} × {d.partnerName} · {formatDate(p.start)} to {formatDate(p.end)} · {p.storeIds.length} stores
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusChip>Draft</StatusChip>
            <span className="text-md font-semibold tabular-nums">{formatAed(p.plannedSpend)}</span>
          </div>
        </div>
        <ul aria-label="The draft's mechanic mix, each with its reason" className="space-y-2.5">
          {d.mix.map((m) => (
            <li key={m.mechanicId} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{m.name}</span> <span className="text-muted">· {m.reason}</span>
              </span>
              <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(m.plannedSpend)}</span>
              <span aria-hidden className="col-span-2 mt-1 block h-1.5 rounded-full bg-surface">
                <span className="block h-full rounded-full bg-chart-1" style={{ width: `${total > 0 ? (m.plannedSpend / total) * 100 : 0}%` }} />
              </span>
            </li>
          ))}
        </ul>
        <section aria-label="Checked now" className="space-y-3 rounded-panel border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Checked now, before you submit</h4>
            <RulesChip label="Envelope and bounce rules" />
          </div>
          <EnvelopeBar label={`${d.envelopeName} with this draft`} figures={{ cap: d.envelope.cap, committed: d.envelope.committed, claimed: d.envelope.claimed, settled: d.envelope.settled, preview: d.envelope.preview }} />
          <ul className="space-y-1 text-sm">
            {d.storesWithoutTargets.length > 0 && (
              <li className="flex flex-wrap items-center gap-2">
                <StatusChip tone="attention">{d.storesWithoutTargets.length} stores without targets</StatusChip>
                <span className="text-muted">{d.storesWithoutTargets.join(", ")}</span>
              </li>
            )}
            {d.blocking.map((b) => (
              <li key={b} className="flex flex-wrap items-center gap-2">
                <StatusChip tone="attention">Would bounce</StatusChip>
                <span className="text-muted">{b}</span>
              </li>
            ))}
          </ul>
        </section>
        <PlannerRationale recommendationId={d.recommendation.id} sourceName={d.sourceName} draftName={d.promotion.name} mix={d.mix} stored={d.rationale} by={actorFor("trade")} />
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={draftLink(p.id)} variant="primary" icon={<ArrowRight aria-hidden />}>
            Review draft
          </ButtonLink>
          <ButtonLink to={reviewLink(d.sourceId)}>Open the {d.sourceName} review</ButtonLink>
        </div>
      </div>
    </article>
  );
}

function NeedsYou({ v }: { v: WorkspaceView }) {
  if (v.needsCount === 0) return <EmptyState icon={<CircleCheck />} title="Nothing needs you" body="Agent drafts, send-backs, trade terms to send, disputes routed to you and reviews to finalise appear here." />;
  return (
    <div className="space-y-5">
      {v.draft !== null && (
        <section aria-label="Agent draft to review" className="space-y-2">
          <SectionTitle count={1}>Agent draft to review</SectionTitle>
          <DraftCard d={v.draft} />
        </section>
      )}
      {v.sentBack.length > 0 && (
        <section aria-label="Sent back" className="space-y-2">
          <SectionTitle count={v.sentBack.length}>Sent back</SectionTitle>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.sentBack.map((s) => (
              <li key={s.promotion.id}>
                <Link to={promotionLink(s.promotion.id)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {s.promotion.name} <span className="font-mono text-xs font-normal text-muted">{s.promotion.id}</span>
                    </span>
                    <span className="block text-xs text-muted">
                      {s.partnerName} · owner {s.ownerName} · sent back by {s.byName} {formatDateTime(s.at)}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <StatusChip tone="critical" icon={<Undo2 aria-hidden />}>
                      Sent back
                    </StatusChip>
                    <span className="whitespace-nowrap text-sm tabular-nums">{formatAed(s.promotion.requestedSpend ?? s.promotion.plannedSpend)} requested</span>
                  </span>
                  {s.note !== null && <span className="col-span-2 text-sm">“{s.note}”</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {v.principalReturns.length > 0 && (
        <section aria-label="Returned by the principal" className="space-y-2">
          <SectionTitle count={v.principalReturns.length}>Returned by the principal</SectionTitle>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.principalReturns.map((r) => (
              <li key={r.promotion.id}>
                <Link to={recordPath("trade", "new", r.promotion.id)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {r.promotion.name} <span className="font-mono text-xs font-normal text-muted">{r.promotion.id}</span>
                    </span>
                    <span className="block text-xs text-muted">
                      {r.partnerName} · disputed by {r.byName} at {r.principalName} {formatDateTime(r.at)}
                    </span>
                  </span>
                  <StatusChip tone="attention" icon={<Undo2 aria-hidden />}>
                    Edit and resubmit
                  </StatusChip>
                  {r.reason !== "" && <span className="col-span-2 text-sm">“{r.reason}”</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {v.termsToSend.length > 0 && (
        <section aria-label="Trade terms to send" className="space-y-2">
          <SectionTitle count={v.termsToSend.length}>Trade terms to send</SectionTitle>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.termsToSend.map((t) => (
              <li key={t.promotion.id}>
                <Link to={`${promotionLink(t.promotion.id)}?tab=terms`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {t.promotion.name} <span className="font-mono text-xs font-normal text-muted">{t.promotion.id}</span>
                    </span>
                    <span className="block text-xs text-muted">
                      {t.partnerName} · {t.next === "generate" ? `approved ${formatDateTime(t.since)}; terms not generated yet` : `terms drafted ${formatDateTime(t.since)}, not sent`}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <StatusChip tone="attention" icon={<FileText aria-hidden />}>
                      {t.next === "generate" ? "Generate terms" : "Send terms"}
                    </StatusChip>
                    <span className="whitespace-nowrap text-sm tabular-nums">{formatAed(t.promotion.plannedSpend)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {v.disputes.length > 0 && (
        <section aria-label="Brand owner disputes routed to the KAM" className="space-y-2">
          <SectionTitle count={v.disputes.length}>Brand owner disputes, routed to the KAM</SectionTitle>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.disputes.map((d) => {
              const body = (
                <>
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {d.principalName} disputes <span className="font-mono text-xs font-normal">{d.packId}</span>
                    </span>
                    <span className="block text-xs text-muted">
                      <span className="font-mono">{d.dispute.id}</span> · {d.reason} · {d.promotionName} · routed to {d.kamName}, key account manager
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(d.dispute.amount)}</span>
                    <span className="flex flex-wrap justify-end gap-1">
                      <StatusChip>{d.status}</StatusChip>
                      <StatusChip tone={d.sla.tone === "neutral" ? "neutral" : d.sla.tone}>{d.sla.label}</StatusChip>
                    </span>
                  </span>
                </>
              );
              return (
                <li key={d.dispute.id}>
                  {d.promotionId !== null ? (
                    <Link to={promotionLink(d.promotionId)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2.5 hover:bg-surface">
                      {body}
                    </Link>
                  ) : (
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2.5">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {v.reviews.length > 0 && (
        <section aria-label="Reviews to finalise" className="space-y-2">
          <SectionTitle count={v.reviews.length}>Reviews to finalise</SectionTitle>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.reviews.map((r) => (
              <li key={r.scorecardId}>
                <Link to={reviewLink(r.promotionId)} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {r.name} <span className="font-mono text-xs font-normal text-muted">{r.promotionId}</span>
                    </span>
                    <span className="block text-xs text-muted">
                      Review opened {formatDateTime(r.openedAt)} · owner {r.ownerName}
                    </span>
                  </span>
                  <StatusChip tone="attention">Review in draft</StatusChip>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function MarketCard({ m }: { m: InMarket }) {
  const now = useNow();
  const p = m.promotion;
  return (
    <li className="space-y-2 px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <Link to={promotionLink(p.id)} className="min-w-0 hover:text-primary">
          <span className="block font-medium">{p.name}</span>
          <span className="block text-xs text-muted">
            <span className="font-mono">{p.id}</span> · {m.partnerName} · ends {formatDate(p.end)}
          </span>
        </Link>
        <StatusChip tone={m.daysLeft <= 7 ? "attention" : "neutral"}>{formatDays(m.daysLeft)} left</StatusChip>
      </div>
      {m.gate !== null ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <ProofMark verified={m.status.verifiedStoreIds.length} total={m.status.total} blocked={m.status.issues.length} />
          </div>
          <p className="text-sm font-medium">{m.status.text}</p>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <StatusChip tone={m.gate.meetsThreshold ? "proof" : "attention"}>
              {m.gate.meetsThreshold ? "Meets" : "Below"} the {formatPct(m.gate.threshold)} evidence gate
            </StatusChip>
            <span className="text-muted">
              {m.gate.heldAmount > 0 ? (
                <>
                  <span className="font-medium tabular-nums text-ink">{formatAed(m.gate.heldAmount)}</span> of {formatAed(m.gate.spend)} display spend would be held if claimed today
                </>
              ) : (
                <>All {formatAed(m.gate.spend)} of display spend is proven</>
              )}
            </span>
          </p>
          {m.issues.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label={`Open issues on ${p.name}`}>
              {m.issues.map((x) => (
                <li key={`${x.storeName}-${x.what}`}>
                  <StatusChip tone={x.what === "Not yet visited" ? "neutral" : "critical"}>
                    {x.storeName}: {x.what.toLowerCase()}
                  </StatusChip>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
      {m.otherProof.length > 0 && (
        <p className="text-xs text-muted">
          {m.gate === null ? "No shelf photos needed: " : "Other lines are "}proven by {m.otherProof.join(" and ")}.
        </p>
      )}
      {m.chaser !== null && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <AgentChip name={AGENTS.evidence_chaser.name} kind="rules" />
          <span>
            {m.chaser.note} · {relativeTime(m.chaser.at, now)}
          </span>
        </p>
      )}
    </li>
  );
}

function Windows({ v }: { v: WorkspaceView }) {
  if (v.windows.length === 0) return <EmptyState title="No seasonal windows ahead" body="Windows come from the calendar master; Ramadan and Eid dates are confirmed by the calendar integration." />;
  return (
    <ul className="divide-y divide-border rounded-panel border border-border" aria-label="Upcoming seasonal windows">
      {v.windows.map((x) => (
        <li key={x.window.id} className="space-y-1.5 px-3 py-2.5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
            <span className="min-w-0">
              <span className="block font-medium">{x.window.name}</span>
              <span className="block text-xs text-muted tabular-nums">
                {windowLabel(x.window.start, x.window.end)}
                {x.window.approximate && " · estimated until the calendar integration confirms the dates"}
              </span>
            </span>
            <StatusChip tone={x.inProgress ? "primary" : "neutral"}>{x.inProgress ? "Now" : `In ${formatDays(x.daysUntil)}`}</StatusChip>
          </div>
          {x.promotions.length === 0 ? (
            <p className="text-xs text-muted">No promotion planned for this window yet.</p>
          ) : (
            <div className="space-y-1">
              <p className="text-xs text-muted">
                {x.promotions.length} planned · <span className="tabular-nums">{formatAed(x.plannedSpend, { compact: true })}</span>
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {x.promotions.map((p) => (
                  <li key={p.id}>
                    <Link to={promotionLink(p.id)} className="inline-flex items-center gap-1 rounded-[4px] border border-border px-1.5 py-0.5 text-xs hover:border-primary hover:text-primary">
                      {p.name}
                      <span className="text-muted">· {p.statusLabel}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function AgentsForYou({ v }: { v: WorkspaceView }) {
  const now = useNow();
  if (v.agentRuns.length === 0) return <EmptyState title="No agent runs since last night" body="Runs by the Next-Cycle Planner, Evidence Chaser and Deadline Shepherd appear here with their reasons." />;
  return (
    <ol className="divide-y divide-border rounded-panel border border-border" aria-label="Agent runs for Trade Marketing since 18:00 yesterday">
      {v.agentRuns.map((r) => (
        <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <AgentChip name={AGENTS[r.agent].name} kind={agentKind(r)} />
            <span className="shrink-0 text-xs text-muted tabular-nums">{relativeTime(r.at, now)}</span>
          </div>
          <p>
            {r.note}
            {r.confidence !== null && <span className="text-muted"> · confidence {formatPct(r.confidence)} at the time of the run</span>}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Pipeline({ v }: { v: WorkspaceView }) {
  const navigate = useNavigate();
  const [stage, setStage] = useState<StageCount["key"] | null>(null);
  const rows = stage === null ? v.pipeline.filter((r) => r.promotion.stage !== "closed") : v.pipeline.filter((r) => r.promotion.stage === stage);
  const selected = v.stages.find((s) => s.key === stage);
  const maxSpend = Math.max(1, ...v.stages.map((s) => s.spend));
  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6 xl:grid-cols-11" aria-label="Promotions by lifecycle stage">
        {v.stages.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              aria-pressed={stage === s.key}
              onClick={() => setStage(stage === s.key ? null : s.key)}
              className={cn(
                "flex w-full flex-col items-start rounded-control border px-2.5 py-2 text-start transition-colors duration-150 hover:bg-surface",
                stage === s.key ? "border-primary bg-primary-soft" : "border-border",
                s.count === 0 && "opacity-60"
              )}
            >
              <span className="text-xs text-muted">{s.label}</span>
              <span className="text-lg font-semibold tabular-nums">{s.count}</span>
              <span className="text-xs text-muted tabular-nums">{formatAed(s.spend, { compact: true })}</span>
              <span aria-hidden className="mt-1.5 block h-1 w-full rounded-full bg-surface">
                <span className={cn("block h-full rounded-full", s.key === "closed" ? "bg-chart-5" : "bg-primary")} style={{ width: `${(s.spend / maxSpend) * 100}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">
          {selected === undefined ? `${rows.length} open promotions, proposal to review. Rejected plans are not in the pipeline.` : `${rows.length} at ${selected.label.toLowerCase()} · ${formatAed(selected.spend)} planned`}
        </p>
        {stage !== null && (
          <Button size="sm" variant="ghost" onClick={() => setStage(null)}>
            Show every open stage
          </Button>
        )}
      </div>
      <div className="rounded-panel border border-border">
        <DataTable
          caption="Promotions in the pipeline"
          rows={rows}
          rowKey={(r) => r.promotion.id}
          onRowClick={(r) => navigate(promotionLink(r.promotion.id))}
          rowLabel={(r) => `Open ${r.promotion.id}, ${r.promotion.name}`}
          empty={<p className="p-4 text-sm text-muted">No promotion at this stage.</p>}
          columns={[
            {
              key: "name",
              header: "Promotion",
              cell: (r) => (
                <span className="block min-w-0 py-1">
                  <span className="block font-medium">{r.promotion.name}</span>
                  <span className="block text-xs text-muted">
                    <span className="font-mono">{r.promotion.id}</span> · {r.ownerName}
                  </span>
                </span>
              )
            },
            { key: "stage", header: "Stage", cell: (r) => r.stageLabel },
            { key: "status", header: "Status", cell: (r) => <StatusChip tone={STATUS_TONE[r.statusLabel] ?? "neutral"}>{r.statusLabel}</StatusChip> },
            { key: "partner", header: "Retailer", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap">{r.partnerName}</span> },
            { key: "window", header: "Window", hideOnMobile: true, cell: (r) => <span className="whitespace-nowrap tabular-nums">{windowLabel(r.promotion.start, r.promotion.end)}</span> },
            { key: "spend", header: "Planned", align: "end", cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatAed(r.promotion.plannedSpend)}</span> }
          ]}
        />
      </div>
    </div>
  );
}

/** Trade Marketing's landing (Act 5): what needs a decision, the pipeline, live execution and the windows ahead. */
export default function Workspace() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(WORKSPACE_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : workspaceView(slice.data, asOf)), [slice.data, asOf]);
  const state = { ...slice, data: view };
  const sk = <Skeleton className="h-48 w-full" />;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="What needs your decision today?"
        meta={`Trade Marketing with the key account view · computed from the records as of ${formatDateTime(asOf)}, Dubai time`}
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="Counts and checks by rules" />
          </>
        }
        actions={
          <ButtonLink to={pagePath("trade", "calendar")} icon={<CalendarRange aria-hidden />}>
            Open calendar
          </ButtonLink>
        }
      />
      <Loaded slice={state} label="Workspace figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Workspace figures"
            stats={[
              { label: "Needs you", value: String(v.needsCount), note: v.draft !== null ? "Start with the agent draft" : v.termsToSend.length > 0 ? "Start with the trade terms" : "Send-backs, disputes and reviews" },
              { label: "Open pipeline", value: `${v.stats.openCount} promotions`, note: `${formatAed(v.stats.openSpend, { compact: true })} planned`, to: pagePath("trade", "calendar") },
              { label: "Awaiting approval", value: String(v.stats.awaitingCount), note: `${formatAed(v.stats.awaitingSpend, { compact: true })} in approval` },
              { label: "In market now", value: String(v.inMarket.length), note: `${v.stats.inMarketVerified} of ${v.stats.inMarketStores} display stores verified` },
              { label: "Next seasonal window", value: v.windows[0] !== undefined ? (v.windows[0].inProgress ? "Now" : formatDays(v.windows[0].daysUntil)) : "None", note: v.windows[0]?.window.name }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Needs you">
            <Loaded slice={state} label="Needs you" skeleton={sk}>
              {(v) => <NeedsYou v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Agents working for you">
            <Loaded slice={state} label="Agents working for you" skeleton={sk}>
              {(v) => <AgentsForYou v={v} />}
            </Loaded>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="In market now" actions={<RulesChip label="Live status by rules" />} bodyClassName="p-0">
            <Loaded slice={state} label="In market now" skeleton={<div className="p-4">{sk}</div>}>
              {(v) =>
                v.inMarket.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title="Nothing in market today" body="Promotions appear here from the first day of their window, with stores verified against the evidence gate." />
                  </div>
                ) : (
                  <ul className="divide-y divide-border" aria-label="Promotions in market now">
                    {v.inMarket.map((m) => (
                      <MarketCard key={m.promotion.id} m={m} />
                    ))}
                  </ul>
                )
              }
            </Loaded>
          </Panel>
          <Panel title="Upcoming seasonal windows" actions={<Link to={pagePath("trade", "calendar")} className="text-sm text-primary hover:underline">Calendar</Link>}>
            <Loaded slice={state} label="Upcoming seasonal windows" skeleton={sk}>
              {(v) => <Windows v={v} />}
            </Loaded>
          </Panel>
        </div>
      </div>
      <Panel title="Pipeline by stage" actions={<RulesChip label="Counted from records" />}>
        <Loaded slice={state} label="Pipeline by stage" skeleton={sk}>
          {(v) => <Pipeline v={v} />}
        </Loaded>
      </Panel>
    </div>
  );
}
