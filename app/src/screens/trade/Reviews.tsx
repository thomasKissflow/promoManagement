import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ChartNoAxesCombined, CircleCheck, FileSearch } from "lucide-react";
import { useLiveAi } from "@/ai/useLiveAi";
import { actorFor, ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDate, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { BaselineChart } from "@/ui/charts/BaselineChart";
import { BarList } from "@/ui/charts/BarList";
import { DivergingBars } from "@/ui/charts/DivergingBars";
import { Waterfall, type WaterfallStep } from "@/ui/charts/Waterfall";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote } from "../shared/ActivityParts";
import { reviewVerdictSpec } from "../shared/aiFacts.logic";
import { LiveAiCard } from "../shared/LiveAiCard";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { SavedNote } from "../shared/SavedNote";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { REVIEW_CLOSE_KEYS, reviewCloseView } from "./reviewClose.logic";
import { defaultReviewId, formatCases, REVIEW_KEYS, reviewView, SCORECARD_LABEL, signedPct, type ReviewView } from "./reviews.logic";

const TONE = { base: "base", incremental: "up", cannibalised: "down", dip: "down", net: "total" } as const;
const promotionLink = (id: string) => recordHref("trade", "promotion", id) ?? pagePath("trade", "promotions");
const reviewLink = (id: string) => recordHref("trade", "review", id) ?? pagePath("trade", "reviews");
/** The next-cycle draft opens in the builder (2E E2), where Rania completes and submits it. */
const draftLink = (id: string) => recordHref("trade", "draft", id) ?? promotionLink(id);
const unit = <span className="text-sm font-normal text-muted"> cases</span>;

function LiftChart({ v }: { v: ReviewView }) {
  return (
    <div className="space-y-4">
      <BaselineChart
        label={`Weekly sell-out of the promoted range at ${v.partnerName}, against the seasonal baseline`}
        points={v.weeks.map((x) => ({ key: x.week, label: x.label, month: x.month, actual: x.actual, baseline: x.baseline, inWindow: x.phase === "window" }))}
        max={v.chartMax}
        axis={(n) => formatCases(Math.round(n))}
        actualLabel="Actual sell-out, cases"
        baselineLabel="Seasonal baseline"
        windowLabel={`${v.promotion.name} window`}
      />
      <DataTable
        caption="Uplift by promoted SKU"
        rows={v.skus}
        rowKey={(s) => s.skuId}
        columns={[
          { key: "sku", header: "Promoted SKU", cell: (s) => <span className="whitespace-nowrap">{s.name}</span> },
          { key: "base", header: "Baseline", align: "end", hideOnMobile: true, cell: (s) => <span className="tabular-nums">{formatCases(s.baselineUnits)}</span> },
          { key: "actual", header: "Actual", align: "end", hideOnMobile: true, cell: (s) => <span className="tabular-nums">{formatCases(s.actualUnits)}</span> },
          { key: "inc", header: "Incremental", align: "end", cell: (s) => <span className="tabular-nums">+{formatCases(s.incrementalUnits)}</span> },
          { key: "lift", header: "Uplift", align: "end", cell: (s) => <span className="font-medium tabular-nums">{signedPct(s.upliftPct)}</span> },
          { key: "dip", header: "Dip after", align: "end", hideOnMobile: true, cell: (s) => <span className="tabular-nums">−{formatCases(s.dipUnits)}</span> }
        ]}
      />
    </div>
  );
}

function Decomposition({ v }: { v: ReviewView }) {
  const steps: WaterfallStep[] = v.decomposition.map((s) => ({ key: s.key, label: s.label, from: s.from, to: s.to, display: s.display, note: s.note, tone: TONE[s.key] }));
  return (
    <div className="space-y-3">
      <Waterfall label="Uplift decomposition in cases" steps={steps} max={v.decompositionMax} axis={(n) => formatCases(n)} />
      <p className="text-xs text-muted">
        Baseline = the {v.review.preWeeks.length} weeks before the window × a seasonal index of {v.figures.seasonalIndex} from {v.review.controlSkuIds.length} control SKUs in the same category. Cannibalisation is the volume the brand&apos;s other SKUs lost against their own baseline; the dip is the promoted range&apos;s shortfall in the {v.review.postWeeks.length} weeks after.
      </p>
    </div>
  );
}

function Returns({ v }: { v: ReviewView }) {
  if (v.mechanics.length === 0) return <EmptyState title="No mechanic spend to compare" body="Returns by mechanic appear once the promotion's lines carry spend." />;
  return (
    <div className="space-y-4">
      {v.headline !== null && <p className="text-base font-medium">{v.headline}</p>}
      <BarList
        label="Incremental cases per AED 1,000 of spend"
        emphasisKey={v.mechanics[0].mechanicId}
        data={v.mechanics.map((m) => ({ key: m.mechanicId, label: m.name, value: m.casesPerThousand, display: `${formatCases(m.casesPerThousand)} cases`, note: `${formatAed(m.spend)} spend · ${formatCases(m.incrementalUnits)} net incremental cases` }))}
      />
      <h3 className="pt-1 text-sm font-semibold">Margin return on spend</h3>
      <DivergingBars
        label="Return on trade spend by mechanic"
        axis={(x) => formatPct(x)}
        positiveLabel="Margin return above its cost"
        negativeLabel="Margin return below its cost"
        data={[...v.mechanics.map((m) => ({ key: m.mechanicId, label: m.name, value: m.roi, display: signedPct(m.roi, 1) })), { key: "all", label: "Whole promotion", value: v.review.roi, display: signedPct(v.review.roi, 1) }]}
      />
      <p className="text-xs text-muted">Return = (incremental margin − spend) ÷ spend. It is margin-based, so a mechanic can lift volume and still return less than it cost; the comparison between mechanics is the cases per AED 1,000.</p>
    </div>
  );
}

function NextCyclePanel({ v }: { v: ReviewView }) {
  const now = useNow();
  const n = v.next;
  if (n === null) {
    return <EmptyState icon={<ChartNoAxesCombined />} title="No next-cycle draft for this promotion" body="The Next-Cycle Planner drafts a follow-on when a review opens and an envelope has room. This review has none on record." />;
  }
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-muted">
          What each mechanic in <span className="font-medium text-ink">{n.draft.name}</span> is ranked on, learned now from the reviews on record.
        </p>
        <ul className="mt-2 divide-y divide-border rounded-panel border border-border text-sm" aria-label="Learned returns for the next cycle">
          {n.learned.map((l) => (
            <li key={l.mechanicId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block font-medium">{l.name}</span>
                <span className="block text-xs text-muted">{l.sourceLabel}</span>
                {l.fromNames.length > 0 && <span className="block text-xs text-muted">From {l.fromNames.join(", ")}</span>}
              </span>
              <span className="text-end">
                <span className="block font-semibold tabular-nums">{formatCases(l.casesPerThousand)}</span>
                <span className="block text-xs text-muted">cases per AED 1,000</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <AgentChip name={AGENTS.next_cycle_planner.name} kind="ai+rules" />
          {n.run !== null && (
            <span className="text-muted tabular-nums">
              drafted {relativeTime(n.run.at, now)}
              {n.run.confidence !== null && ` · confidence ${formatPct(n.run.confidence)} at the time of the run`}
            </span>
          )}
        </div>
        <ul className="space-y-1.5 text-sm" aria-label="The draft's mechanic mix with its reasons">
          {n.mix.map((m) => (
            <li key={m.mechanicId} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
              <span className="min-w-0">
                <span className="font-medium">{m.name}</span> <span className="text-muted">· {m.reason}</span>
              </span>
              <span className="whitespace-nowrap tabular-nums">{formatAed(m.plannedSpend)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Others({ v }: { v: ReviewView }) {
  const navigate = useNavigate();
  return (
    <DataTable
      caption="Other reviewed promotions"
      rows={v.others}
      rowKey={(o) => o.promotionId}
      onRowClick={(o) => navigate(reviewLink(o.promotionId))}
      rowLabel={(o) => `Open the review of ${o.name}`}
      empty={<p className="p-4 text-sm text-muted">No other promotion has a complete review yet.</p>}
      columns={[
        {
          key: "name",
          header: "Promotion",
          cell: (o) => (
            <span className="block min-w-0">
              <span className="block truncate font-medium">{o.name}</span>
              <span className="block font-mono text-xs text-muted">{o.promotionId}</span>
            </span>
          )
        },
        { key: "partner", header: "Retailer", hideOnMobile: true, cell: (o) => o.partnerName },
        { key: "end", header: "Ended", hideOnMobile: true, cell: (o) => <span className="whitespace-nowrap tabular-nums">{formatDate(o.end)}</span> },
        { key: "lift", header: "Gross uplift", align: "end", cell: (o) => <span className="tabular-nums">{signedPct(o.upliftPct)}</span> },
        { key: "net", header: "Net incremental", align: "end", hideOnMobile: true, cell: (o) => <span className="tabular-nums">{formatCases(o.netIncrementalUnits)}</span> },
        { key: "roi", header: "Margin return", align: "end", hideOnMobile: true, cell: (o) => <span className="tabular-nums">{signedPct(o.roi, 1)}</span> },
        { key: "status", header: "Review", align: "end", cell: (o) => <StatusChip tone={o.scorecard === "final" ? "proof" : o.scorecard === "draft" ? "attention" : "neutral"}>{SCORECARD_LABEL[o.scorecard]}</StatusChip> }
      ]}
    />
  );
}

/** Close review on the spine (D61): enabled only at ACT.REVIEW, as the initiator; before it, says why. */
function ReviewClose({ promotionId }: { promotionId: string }) {
  const slice = useWorldSlice(REVIEW_CLOSE_KEYS);
  const r = useMemo(() => (slice.data === undefined ? null : reviewCloseView(slice.data, promotionId, ROLE_PERSON.trade)), [slice.data, promotionId]);
  const write = useWrite((s, by: string) => s.tradeActivities.closeReview(promotionId, { byPersonId: by }));
  const [done, setDone] = useState<string | null>(null);
  if (r === null) return null;
  return (
    <section aria-label="Review on the activity spine" className="space-y-2 rounded-panel border border-border p-4 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Review on the activity spine</span>
        <StatusChip tone="primary">{r.stageLabel}</StatusChip>
      </p>
      {done !== null ? (
        <p className="text-proof">{done}</p>
      ) : r.canClose ? (
        <>
          <ActingAsNote acting={r.acting} />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<CircleCheck aria-hidden />} disabled={r.acting === null} loading={write.pending} onClick={() => r.acting !== null && void write.run(r.acting.personId).then(() => setDone(`Review closed: the activity is completed${r.nextCycleId !== null ? `; next cycle drafted as ${r.nextCycleId}` : ""}.`)).catch(() => undefined)}>
              Close review
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </>
      ) : (
        <>
          <p className="text-muted">{r.note}</p>
          {r.fastForward !== null && <AcceptFastForward promotionId={promotionId} ff={r.fastForward} />}
        </>
      )}
    </section>
  );
}

const FAST_FORWARD_NOTE = "Recorded by the presenter on stage (fast-forward: Act 4 was skipped).";

/** D61: Act 4 skipped. A real acceptance recorded for the principal of record, by the presenter, and labelled so (D47). */
function AcceptFastForward({ promotionId, ff }: { promotionId: string; ff: NonNullable<ReturnType<typeof reviewCloseView>>["fastForward"] & object }) {
  const write = useWrite((s, by: string) => s.tradeActivities.principalAccept(promotionId, { byPersonId: by, comment: FAST_FORWARD_NOTE }));
  return (
    <div className="space-y-1.5 rounded-control border border-dashed border-primary/40 bg-primary-soft/40 p-3">
      <p className="flex flex-wrap items-center gap-2">
        <StatusChip tone="primary">Presenter only</StatusChip>
        <span>
          Recorded for {ff.personName}, the principal of record at {ff.principalName}: a real acceptance, made by the presenter on stage, with that note on the activity log.
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" loading={write.pending} disabled={write.saved !== null} onClick={() => void write.run(ff.personId).catch(() => undefined)}>
          {ff.label}
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}

/** F10: the model's verdict ("was the lift real?", stop / start / continue) from the uplift engine's figures (Phase 7). */
function Verdict({ v }: { v: ReviewView }) {
  const spec = reviewVerdictSpec(v);
  const ai = useLiveAi({
    feature: "reviewVerdict",
    kind: "review_verdict",
    recordRef: v.scorecard !== null ? { kind: "scorecard", id: v.scorecard.id } : { kind: "promotion", id: v.promotion.id },
    tag: "AI + rules",
    basis: "the uplift engine's figures on this page",
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => r,
    by: actorFor("trade")
  });
  const stored = v.verdict;
  return (
    <LiveAiCard
      ai={ai}
      title={`Review verdict${v.scorecard !== null ? ` · ${v.scorecard.status}` : ""}`}
      tag="AI + rules"
      basis="the uplift engine's figures on this page"
      rulesVerdict={<RulesChip label={`Net lift ${v.figures.netPct}`} />}
      fallback={stored !== null ? { state: "preview", basis: stored.basis, body: stored.text } : { state: "preview" }}
    />
  );
}

function Body({ v }: { v: ReviewView }) {
  const p = v.promotion;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            Was the lift real? {p.name} · <span className="font-mono text-base">{p.id}</span>
          </>
        }
        chips={
          <>
            <StatusChip tone={v.scorecardState === "final" ? "proof" : v.scorecardState === "draft" ? "attention" : "neutral"}>{SCORECARD_LABEL[v.scorecardState]}</StatusChip>
            <RulesChip label="Computed by the uplift engine" />
          </>
        }
        meta={`${v.brandName} × ${v.partnerName} · ${formatDate(p.start)} to ${formatDate(p.end)} · ${v.review.windowWeeks.length} weeks of sell-out against a seasonal baseline`}
        actions={
          <>
            <ButtonLink to={promotionLink(p.id)}>Open promotion</ButtonLink>
            {v.next !== null && (
              <ButtonLink to={draftLink(v.next.draft.id)} variant="primary" icon={<ArrowRight aria-hidden />}>
                Open next-cycle draft
              </ButtonLink>
            )}
          </>
        }
      />
      <StatStrip
        label="Uplift figures"
        stats={[
          { label: "Gross uplift", value: v.figures.grossPct, note: `+${v.figures.gross} cases` },
          { label: "Seasonal baseline", value: <>{v.figures.baseline}{unit}</>, note: `${v.review.preWeeks.length} weeks before × season ${v.figures.seasonalIndex}` },
          { label: "Cannibalised", value: <>{v.figures.cannibalised}{unit}</>, note: v.figures.cannibalisedNames.join(", ") || "No sister SKU lost volume" },
          { label: "Post-promotion dip", value: <>{v.figures.dip}{unit}</>, note: `${v.review.postWeeks.length} weeks after the window` },
          { label: "Net incremental", value: <>{v.figures.net}{unit}</>, note: `${v.figures.netPct} over the baseline` }
        ]}
      />
      <ReviewClose promotionId={p.id} />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Baseline vs actual, weekly" actions={<RulesChip label="Uplift engine" />}>
            <LiftChart v={v} />
          </Panel>
          <Panel title="Uplift decomposition" actions={<RulesChip label="Uplift engine" />}>
            <Decomposition v={v} />
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Verdict v={v} />
          <Panel title="Return by mechanic" actions={<RulesChip label="Uplift engine" />}>
            <Returns v={v} />
          </Panel>
          <Panel title="What the next cycle learns">
            <NextCyclePanel v={v} />
          </Panel>
        </div>
      </div>
      <Panel title="Other reviewed promotions" bodyClassName="p-0">
        <Others v={v} />
      </Panel>
    </div>
  );
}

/** Reviews (Act 5): the post-event review Trade Marketing lands on, or the one opened at /trade/reviews/:id. */
export default function Reviews({ id }: { id?: string }) {
  const slice = useWorldSlice(REVIEW_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const target = id ?? defaultReviewId(slice.data, asOf);
    return { target, v: target === null ? null : reviewView(slice.data, target, asOf) };
  }, [slice.data, id, asOf]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This review" skeleton={<PageSkeleton />}>
      {({ target, v }) =>
        v !== null ? (
          <Body v={v} />
        ) : (
          <div className="p-6">
            <EmptyState
              icon={<FileSearch />}
              title={target === null ? "No promotion is ready for review" : `No review for ${target} yet`}
              body="A review opens once a promotion has ended and the retailer's sell-out covers every week of its window."
              action={id !== undefined ? <ButtonLink to={pagePath("trade", "reviews")}>Back to reviews</ButtonLink> : undefined}
            />
          </div>
        )
      }
    </Loaded>
  );
}
