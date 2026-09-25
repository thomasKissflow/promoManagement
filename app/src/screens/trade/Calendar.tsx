import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftRight, ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { pagePath } from "@/app/roles";
import { cn } from "@/lib/cn";
import { formatDate, formatDays } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import {
  CALENDAR_KEYS, CALENDAR_STEP_MONTHS, calendarView, PHASE_LABEL, WARNING_RULE, windowLabel, type CalendarGroup, type CalendarView, type CalendarWarning, type Phase, type WarningTiming
} from "./calendar.logic";

const promotionLink = (id: string) => recordHref("trade", "promotion", id) ?? pagePath("trade", "promotions");
const LABEL_COL = "grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]";
const BAR: Record<Phase, string> = {
  planning: "border border-dashed border-chart-5 bg-chart-5/20",
  approval: "bg-chart-3",
  scheduled: "bg-chart-2",
  in_market: "bg-chart-1",
  after: "bg-chart-4"
};
const TIMING: Record<WarningTiming, { label: string; tone: "attention" | "neutral" | "primary" }> = {
  now: { label: "Happening now", tone: "primary" },
  upcoming: { label: "Upcoming", tone: "neutral" },
  ended: { label: "Ended", tone: "neutral" }
};

function Legend({ v }: { v: CalendarView }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-label="Bar colours">
      {v.phases.map((ph) => (
        <li key={ph} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn("inline-block h-2.5 w-4 rounded-[2px]", BAR[ph])} />
          {PHASE_LABEL[ph]}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-2.5 w-4 rounded-[2px] border border-dashed border-ink/25 bg-ink/[0.05]" />
        Seasonal window
      </li>
      <li className="inline-flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-3 w-0.5 bg-primary" />
        Today
      </li>
      <li className="inline-flex items-center gap-1.5">
        <TriangleAlert aria-hidden className="size-3 text-attention-ink" />
        Overlap warning
      </li>
    </ul>
  );
}

function Timeline({ v }: { v: CalendarView }) {
  if (v.lanes.length === 0) return <EmptyState title="No promotions in these months" body="Move earlier or later to see the promotions around them." />;
  return (
    <div data-scroll-x className="overflow-x-auto">
      <div className="min-w-[46rem]">
        {/* Month and seasonal-window header */}
        <div className={cn("grid border-b border-border", LABEL_COL)}>
          <div className="px-3 py-1.5 text-xs font-medium text-muted">Promotion</div>
          <div className="relative h-7" aria-hidden>
            {v.range.months.map((m) => (
              <span key={m.key} className="absolute inset-y-0 border-s border-border ps-1.5 pt-1.5 text-xs font-medium text-muted" style={{ insetInlineStart: `${m.start * 100}%`, width: `${m.width * 100}%` }}>
                {m.label}
              </span>
            ))}
            {v.today !== null && <span className="absolute bottom-0 top-1 w-0.5 bg-primary" style={{ insetInlineStart: `${v.today * 100}%` }} />}
          </div>
          <div className="px-3 py-1 text-xs text-muted">Seasonal windows</div>
          <div className="relative h-6 border-t border-border" aria-hidden>
            {v.bands.map((b) => (
              <span
                key={b.window.id}
                title={`${b.window.name}: ${windowLabel(b.window.start, b.window.end)}${b.window.approximate ? " (estimated)" : ""}`}
                className="absolute top-1 bottom-1 overflow-hidden whitespace-nowrap rounded-[3px] border border-dashed border-ink/25 bg-ink/[0.05] px-1 text-[11px] leading-4 text-ink"
                style={{ insetInlineStart: `${b.span.start * 100}%`, width: `max(${b.span.width * 100}%, 3px)` }}
              >
                {b.span.width > 0.07 ? b.window.name : ""}
              </span>
            ))}
            {v.today !== null && (
              <span className="absolute inset-y-0 w-0.5 bg-primary" style={{ insetInlineStart: `${v.today * 100}%` }}>
                <span className="absolute start-full top-1 ms-0.5 rounded-[3px] bg-primary px-1 text-[11px] font-medium leading-4 text-on-primary">Today</span>
              </span>
            )}
          </div>
        </div>
        {/* Lanes */}
        <div className="relative">
          <div aria-hidden className={cn("pointer-events-none absolute inset-0 grid", LABEL_COL)}>
            <span />
            <span className="relative">
              {v.range.months.map((m) => (
                <span key={m.key} className="absolute inset-y-0 border-s border-border/70" style={{ insetInlineStart: `${m.start * 100}%` }} />
              ))}
              {v.bands.map((b) => (
                <span key={b.window.id} className="absolute inset-y-0 bg-ink/[0.035]" style={{ insetInlineStart: `${b.span.start * 100}%`, width: `${b.span.width * 100}%` }} />
              ))}
              {v.today !== null && <span className="absolute inset-y-0 w-0.5 bg-primary" style={{ insetInlineStart: `${v.today * 100}%` }} />}
            </span>
          </div>
          {v.lanes.map((lane) => (
            <section key={lane.id} aria-label={`${lane.name}, ${lane.rows.length} promotions`}>
              <h3 className="relative border-b border-border bg-surface/80 px-3 py-1.5 text-sm font-semibold">
                {lane.name} <span className="font-normal text-muted">· {lane.rows.length}</span>
              </h3>
              <ul>
                {lane.rows.map((r) => (
                  <li key={r.id} className={cn("grid min-h-10 items-center border-b border-border/70 last:border-b-0", LABEL_COL)}>
                    <Link to={promotionLink(r.id)} className="relative min-w-0 px-3 py-1 hover:text-primary">
                      <span className="block truncate text-sm font-medium">{r.name}</span>
                      <span className="block truncate text-xs text-muted">
                        {r.subtitle} · {r.statusLabel}
                      </span>
                    </Link>
                    <div className="relative h-10">
                      <Link
                        to={promotionLink(r.id)}
                        aria-label={`${r.name}, ${windowLabel(r.start, r.end)}, ${PHASE_LABEL[r.phase].toLowerCase()}${r.warnings > 0 ? `, ${r.warnings} overlap warning${r.warnings === 1 ? "" : "s"}` : ""}`}
                        title={`${r.name} · ${windowLabel(r.start, r.end)}`}
                        className={cn("absolute top-2.5 bottom-2.5 flex items-center justify-end rounded-[4px] px-1 hover:opacity-80", BAR[r.phase], r.span.clippedStart && "rounded-s-none", r.span.clippedEnd && "rounded-e-none")}
                        style={{ insetInlineStart: `${r.span.start * 100}%`, width: `max(${r.span.width * 100}%, 6px)` }}
                      >
                        {r.warnings > 0 && (
                          <span className="grid size-4 place-items-center rounded-full bg-bg">
                            <TriangleAlert aria-hidden className="size-3 text-attention-ink" />
                          </span>
                        )}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function WarningItem({ x }: { x: CalendarWarning }) {
  const rule = WARNING_RULE[x.kind];
  return (
    <li className="space-y-1.5 px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={x.kind === "cannibalisation" ? "attention" : "neutral"} icon={x.kind === "cannibalisation" ? <TriangleAlert aria-hidden /> : <ArrowLeftRight aria-hidden />}>
          {rule.title}
        </StatusChip>
        <StatusChip tone={TIMING[x.timing].tone}>{TIMING[x.timing].label}</StatusChip>
        <span className="text-xs text-muted tabular-nums">
          {windowLabel(x.overlapStart, x.overlapEnd)} · {formatDays(x.days)} together
        </span>
      </div>
      <p className="text-sm">
        {x.promotionIds.map((id, i) => (
          <span key={id}>
            {i > 0 && <span className="text-muted"> and </span>}
            <Link to={promotionLink(id)} className="font-medium text-primary hover:underline">
              {x.names[i]}
            </Link>{" "}
            <span className="font-mono text-xs text-muted">{id}</span>
          </span>
        ))}
      </p>
      <p className="text-sm text-muted">{x.text}</p>
      {x.sharedSkuNames.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="SKUs in both">
          {x.sharedSkuNames.map((n) => (
            <li key={n}>
              <StatusChip>{n}</StatusChip>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Warnings({ v }: { v: CalendarView }) {
  const open = v.warnings.filter((x) => x.timing !== "ended");
  const ended = v.warnings.filter((x) => x.timing === "ended");
  if (v.warnings.length === 0) return <EmptyState title="No overlaps" body="No two promotions share a retailer and category, or the same SKUs across retailers, in overlapping windows." />;
  return (
    <div className="space-y-4">
      {open.length === 0 ? (
        <p className="text-sm text-muted">No live or upcoming overlaps. Earlier ones are listed for the record.</p>
      ) : (
        <ul className="divide-y divide-border rounded-panel border border-border" aria-label="Live and upcoming overlap warnings">
          {open.map((x) => (
            <WarningItem key={x.id} x={x} />
          ))}
        </ul>
      )}
      {ended.length > 0 && (
        <details className="group rounded-panel border border-border">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium hover:bg-surface">
            {ended.length} overlaps that have ended, for the record
          </summary>
          <ul className="divide-y divide-border border-t border-border" aria-label="Ended overlaps">
            {ended.map((x) => (
              <WarningItem key={x.id} x={x} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Rules({ v }: { v: CalendarView }) {
  return (
    <ul className="space-y-3">
      {(Object.keys(WARNING_RULE) as Array<keyof typeof WARNING_RULE>).map((k) => {
        const all = v.warnings.filter((x) => x.kind === k);
        const open = all.filter((x) => x.timing !== "ended").length;
        return (
          <li key={k} className="space-y-1 rounded-panel border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">{WARNING_RULE[k].title}</span>
              <span className="text-sm tabular-nums">
                <span className="font-semibold">{open}</span> <span className="text-muted">open · {all.length - open} ended</span>
              </span>
            </div>
            <p className="text-sm text-muted">{WARNING_RULE[k].rule}.</p>
          </li>
        );
      })}
      <li className="text-xs text-muted">Category is the retailer&apos;s category (Beverages, Snacks, Personal care), the level the uplift engine compares against. Rejected and withdrawn plans are left out; drafts are checked, so a clash shows before it is submitted. No model is involved.</li>
    </ul>
  );
}

/** Trade Marketing's calendar (EXPERIENCE §4.3): who is on promotion when, and where promotions collide. */
export default function Calendar() {
  const slice = useWorldSlice(CALENDAR_KEYS);
  const asOf = useAsOf();
  const [group, setGroup] = useState<CalendarGroup>("retailer");
  const [shift, setShift] = useState(0);
  const view = useMemo(() => (slice.data === undefined ? undefined : calendarView(slice.data, asOf, { group, shift })), [slice.data, asOf, group, shift]);
  const state = { ...slice, data: view };
  const sk = <Skeleton className="h-64 w-full" />;
  const byKind = (k: CalendarWarning["kind"]) => view?.warnings.filter((x) => x.kind === k && x.timing !== "ended").length ?? 0;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={view === undefined ? "Promotions by window" : `Promotions by window · ${view.range.label}`}
        chips={<RulesChip label="Warnings by rules" />}
        meta={view === undefined ? "Loading" : `${view.counts.total} promotions across ${view.counts.retailers} retailers and ${view.counts.principals} brand owners · seasonal windows shaded · as of ${formatDate(asOf)}`}
        actions={
          <>
            <div role="group" aria-label="Group the calendar" className="inline-flex rounded-control border border-border p-0.5">
              {(["retailer", "principal"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={group === g}
                  onClick={() => setGroup(g)}
                  className={cn("min-h-7 rounded-[4px] px-2.5 text-sm font-medium transition-colors duration-150", group === g ? "bg-primary-soft text-primary" : "text-muted hover:text-ink")}
                >
                  {g === "retailer" ? "By retailer" : "By brand owner"}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Months shown" className="inline-flex items-center gap-1">
              <Button size="sm" icon={<ChevronLeft aria-hidden className="rtl:rotate-180" />} onClick={() => setShift(shift - CALENDAR_STEP_MONTHS)}>
                Earlier
              </Button>
              <Button size="sm" disabled={shift === 0} onClick={() => setShift(0)}>
                This season
              </Button>
              <Button size="sm" onClick={() => setShift(shift + CALENDAR_STEP_MONTHS)}>
                Later
                <ChevronRight aria-hidden className="rtl:rotate-180" />
              </Button>
            </div>
          </>
        }
      />
      <Loaded slice={state} label="Calendar figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Calendar figures"
            stats={[
              { label: "Promotions in view", value: `${v.inView} of ${v.counts.total}`, note: v.outOfView > 0 ? `${v.outOfView} outside these months` : "All in view" },
              { label: "Open overlap warnings", value: String(v.counts.openWarnings), note: `${byKind("cannibalisation")} cannibalisation · ${byKind("channel")} channel` },
              { label: "In market now", value: String(v.counts.inMarket), note: "Approved, inside their window" },
              { label: "Seasonal windows in view", value: String(v.bands.length), note: v.bands.some((b) => b.window.approximate) ? "Lunar dates estimated" : "Dates confirmed" },
              { label: "Retailers and brand owners", value: `${v.counts.retailers} · ${v.counts.principals}`, note: group === "retailer" ? "Grouped by retailer" : "Grouped by brand owner" }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Calendar" bodyClassName="p-0" actions={<span className="hidden text-xs text-muted md:inline">Select a promotion to open its record</span>}>
        <Loaded slice={state} label="Calendar" skeleton={<div className="p-4">{sk}</div>}>
          {(v) => (
            <div>
              <div className="border-b border-border px-4 py-2.5">
                <Legend v={v} />
              </div>
              <Timeline v={v} />
            </div>
          )}
        </Loaded>
      </Panel>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <Panel title="Overlap and cannibalisation warnings" className="xl:col-span-8" actions={<RulesChip label="Rules" />}>
          <Loaded slice={state} label="Overlap warnings" skeleton={sk}>
            {(v) => <Warnings v={v} />}
          </Loaded>
        </Panel>
        <Panel title="The rules behind the warnings" className="xl:col-span-4">
          <Loaded slice={state} label="The rules" skeleton={sk}>
            {(v) => <Rules v={v} />}
          </Loaded>
        </Panel>
      </div>
    </div>
  );
}
