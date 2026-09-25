import { useEffect, useMemo, useRef } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, FilePlus2 } from "lucide-react";
import { pagePath, recordPath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { ButtonLink } from "@/ui/ButtonLink";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { BUILDER_KEYS, builderView, draftsInProgress, latestAgentDraftId, neighbours, stepFrom, type BuilderView, type StepKey } from "./builder.logic";
import { BudgetStep, ForecastStep, ReviewStep } from "./BuilderChecks";
import { LinesStep, ProposalStep, ScopeStep } from "./BuilderPlan";

const builderLink = (id: string, step?: StepKey) => `${recordPath("trade", "new", id)}${step === undefined ? "" : `?step=${step}`}`;
const promotionLink = (id: string) => recordHref("trade", "promotion", id) ?? pagePath("trade", "promotions");

function Stepper({ v, current }: { v: BuilderView; current: StepKey }) {
  return (
    <nav aria-label="Builder steps">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-6">
        {v.steps.map((s, i) => {
          const on = s.key === current;
          return (
            <li key={s.key} className="min-w-0">
              <Link
                to={{ search: `?step=${s.key}` }}
                aria-current={on ? "step" : undefined}
                className={cn(
                  "flex h-full min-w-0 items-start gap-2.5 rounded-panel border px-3 py-2 transition-colors duration-150 ease-out-quart",
                  on ? "border-primary bg-primary-soft" : "border-border bg-bg hover:border-ink/30 hover:bg-surface"
                )}
              >
                <span aria-hidden className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums", on ? "bg-primary text-on-primary" : "bg-surface text-muted ring-1 ring-border")}>
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className={cn("block text-sm font-medium sm:truncate", on && "text-primary")}>{s.label}</span>
                  <span className={cn("flex items-center gap-1 text-xs tabular-nums sm:truncate", s.attention ? "text-attention-ink" : "text-muted")}>
                    {s.attention && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-attention" />}
                    {s.summary}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The sticky summary rail (EXPERIENCE §4.3): spend, envelope %, the forecast and the route, all live. */
function SummaryRail({ v }: { v: BuilderView }) {
  const rows: Array<{ label: string; value: string; note: string; tone?: "attention" | "critical" | "proof"; step: StepKey }> = [
    { label: "Planned spend", value: formatAed(v.lines.total), note: `${v.lines.groups.length} mechanics · ${v.lines.rows.length} lines`, step: "lines" },
    { label: "Envelope with this plan", value: v.budget.pct, note: `${formatAed(v.budget.after, { compact: true })} of ${formatAed(v.budget.position.cap, { compact: true })}`, tone: v.budget.tone === "critical" ? "critical" : v.budget.tone === "attention" ? "attention" : undefined, step: "budget" },
    { label: "Forecast incremental", value: `${v.forecast.figures.incLow}–${v.forecast.figures.incHigh}`, note: `cases · point ${v.forecast.figures.incPoint}`, step: "forecast" },
    { label: "Forecast margin return", value: v.forecast.figures.roi, note: `${v.forecast.figures.roiLow} to ${v.forecast.figures.roiHigh}`, step: "forecast" },
    {
      label: "Bounce check",
      value: v.review.submitted ? "Submitted" : v.review.blocking > 0 ? `${v.review.blocking} to fix` : "Ready",
      note: v.review.advisory > 0 ? `${v.review.advisory} advisory` : "Rules",
      tone: v.review.submitted ? "proof" : v.review.blocking > 0 ? "attention" : "proof",
      step: "review"
    },
    { label: "Approval route", value: v.review.authority.approverTitle ?? "Funds step only", note: v.review.authority.next === "authority" ? `Funds, then level ${v.review.authority.requiredLevel}` : "Funds approval only", step: "review" }
  ];
  const tone = { attention: "text-attention-ink", critical: "text-critical-ink", proof: "text-proof" } as const;
  return (
    <aside aria-label="Plan summary" className="min-w-0 rounded-panel border border-border bg-bg 2xl:sticky 2xl:top-4 2xl:col-start-2 2xl:row-start-1">
      <h2 className="border-b border-border px-4 py-2 text-sm font-semibold">Plan summary · live</h2>
      <dl className="grid grid-cols-2 divide-border sm:grid-cols-3 xl:grid-cols-6 xl:divide-x rtl:divide-x-reverse 2xl:grid-cols-1 2xl:divide-x-0 2xl:divide-y">
        {rows.map((r) => (
          <div key={r.label} className="min-w-0 border-b border-border xl:border-b-0">
            <Link to={{ search: `?step=${r.step}` }} className="block h-full px-4 py-2.5 hover:bg-surface">
              <dt className="truncate text-xs text-muted">{r.label}</dt>
              <dd className={cn("text-md font-semibold tabular-nums", r.tone !== undefined && tone[r.tone])}>{r.value}</dd>
              <dd className="truncate text-xs text-muted">{r.note}</dd>
            </Link>
          </div>
        ))}
      </dl>
    </aside>
  );
}

function StepNav({ step }: { step: StepKey }) {
  const { prev, next } = neighbours(step);
  return (
    <nav aria-label="Step navigation" className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
      {prev !== null ? (
        <ButtonLink to={`?step=${prev.key}`} icon={<ArrowLeft aria-hidden className="rtl:rotate-180" />}>
          Back: {prev.label}
        </ButtonLink>
      ) : (
        <span />
      )}
      {next !== null && (
        <ButtonLink to={`?step=${next.key}`} variant="primary" icon={<ArrowRight aria-hidden className="rtl:rotate-180" />}>
          Next: {next.label}
        </ButtonLink>
      )}
    </nav>
  );
}

function Body({ v, asOf }: { v: BuilderView; asOf: string }) {
  const [params] = useSearchParams();
  const step = stepFrom(params.get("step"));
  const p = v.promotion;
  const title = BUILDER_STEP_TITLE[step];
  // A new step starts at the top of the page, not wherever the last one was scrolled to.
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    top.current?.closest("main")?.scrollTo({ top: 0 });
  }, [step]);
  return (
    <div ref={top} className="space-y-5 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            {p.name} · <span className="font-mono text-base">{p.id}</span>
          </>
        }
        chips={
          <>
            <StatusChip tone={v.editable ? "neutral" : "primary"}>{v.statusLabel}</StatusChip>
            {v.origin !== null && <AgentChip name={`Drafted by ${AGENTS.next_cycle_planner.name}`} kind="ai+rules" />}
          </>
        }
        meta={`${v.brandName} × ${v.partnerName} · ${formatDate(p.start)} to ${formatDate(p.end)}${v.proposal.windowName !== null ? ` · ${v.proposal.windowName}` : ""} · ${v.envelopeName}`}
        actions={<ButtonLink to={promotionLink(p.id)}>Open in Promotion 360</ButtonLink>}
      />
      <Stepper v={v} current={step} />
      <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_17rem] 2xl:gap-6">
        <SummaryRail v={v} />
        <section aria-label={title} className="min-w-0 space-y-6 2xl:col-start-1 2xl:row-start-1">
          {step === "proposal" && <ProposalStep v={v} asOf={asOf} />}
          {step === "scope" && <ScopeStep v={v} />}
          {step === "lines" && <LinesStep v={v} />}
          {step === "forecast" && <ForecastStep v={v} />}
          {step === "budget" && <BudgetStep v={v} />}
          {step === "review" && <ReviewStep v={v} asOf={asOf} />}
          <StepNav step={step} />
        </section>
      </div>
    </div>
  );
}

const BUILDER_STEP_TITLE: Record<StepKey, string> = {
  proposal: "Step 1 of 6: Proposal",
  scope: "Step 2 of 6: Scope",
  lines: "Step 3 of 6: Mechanics & lines",
  forecast: "Step 4 of 6: Forecast & P&L",
  budget: "Step 5 of 6: Budget check",
  review: "Step 6 of 6: Review & submit"
};

function BuilderFor({ id }: { id: string }) {
  const slice = useWorldSlice(BUILDER_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: builderView(slice.data, id, asOf) }), [slice.data, id, asOf]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This plan" skeleton={<PageSkeleton />}>
      {({ v }) =>
        v !== null ? (
          <Body v={v} asOf={asOf} />
        ) : (
          <div className="p-6">
            <EmptyState icon={<FilePlus2 />} title={`Promotion ${id} was not found`} body="Check the reference, or open a draft from the workspace." action={<ButtonLink to={pagePath("trade", "new")}>Drafts in progress</ButtonLink>} />
          </div>
        )
      }
    </Loaded>
  );
}

/** New promotion without an id: the newest agent draft opens in the builder; otherwise the drafts in progress. */
function NewPromotion() {
  const slice = useWorldSlice(["promotions", "retailPartners"] as const);
  const navigate = useNavigate();
  return (
    <Loaded slice={slice} label="Drafts in progress" skeleton={<PageSkeleton />}>
      {(w) => {
        const agentDraft = latestAgentDraftId(w);
        if (agentDraft !== null) return <Navigate to={builderLink(agentDraft)} replace />;
        const drafts = draftsInProgress(w);
        return (
          <div className="space-y-5 p-4 sm:p-6">
            <ScreenHeader title="Drafts in progress" meta="No agent draft is waiting for you. Open a draft or a sent-back plan to continue it in the builder." />
            {drafts.length === 0 ? (
              <EmptyState icon={<FilePlus2 />} title="Nothing in progress" body="The Next-Cycle Planner drafts the next promotion when a review opens. Blank promotions and templates arrive in a later phase." />
            ) : (
              <div className="rounded-panel border border-border">
                <DataTable
                  caption="Drafts in progress"
                  rows={drafts}
                  rowKey={(d) => d.id}
                  onRowClick={(d) => navigate(builderLink(d.id))}
                  rowLabel={(d) => `Open ${d.name} in the builder`}
                  columns={[
                    {
                      key: "name",
                      header: "Promotion",
                      cell: (d) => (
                        <span className="block min-w-0 py-1.5">
                          <span className="block truncate font-medium">{d.name}</span>
                          <span className="block font-mono text-xs text-muted">{d.id}</span>
                        </span>
                      )
                    },
                    { key: "partner", header: "Retailer", hideOnMobile: true, cell: (d) => d.partnerName },
                    { key: "status", header: "Status", cell: (d) => <StatusChip tone={d.status === "Sent back" ? "attention" : "neutral"}>{d.status}</StatusChip> },
                    { key: "spend", header: "Planned", align: "end", cell: (d) => <span className="tabular-nums">{formatAed(d.spend)}</span> }
                  ]}
                />
              </div>
            )}
            <p className="text-xs text-muted">Blank promotions and templates arrive in a later phase.</p>
          </div>
        );
      }}
    </Loaded>
  );
}

/** Trade Marketing's builder (Act 6) at /trade/new/:id; /trade/new opens the newest agent draft. */
export default function Builder({ id }: { id?: string }) {
  return id === undefined ? <NewPromotion /> : <BuilderFor id={id} />;
}
