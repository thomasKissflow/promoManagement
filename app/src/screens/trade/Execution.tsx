import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Store as StoreIcon, TriangleAlert } from "lucide-react";
import { pagePath } from "@/app/roles";
import { AGENTS, type Person } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatAed, formatDate, formatDateTime, formatDays, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { StoreMap, type LegendItem } from "@/ui/map/StoreMap";
import { legendSentence } from "@/ui/map/storeMap.logic";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EvidenceCard } from "../shared/EvidenceCard";
import { FastForwardCard } from "../shared/FastForwardCard";
import { SIMULATED_LABEL } from "../shared/fieldActivity.logic";
import { recordHref } from "../shared/links";
import { Loaded } from "../shared/Loaded";
import { ProofMark } from "../shared/ProofMark";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { ProofQueue } from "./ProofQueue";
import { EXECUTION_KEYS, executionView, storeMapPoints, storesByCity, type ExecutionPromotion, type StoreCell, type StoreState } from "./execution.logic";

const STATE: Record<StoreState, { label: string; tone: Tone }> = {
  verified: { label: "Verified", tone: "proof" },
  issue: { label: "Issue", tone: "critical" },
  missed: { label: "Visit missed", tone: "critical" },
  not_visited: { label: "Not yet visited", tone: "neutral" }
};
/** Shape and colour both carry the state on the map, and the legend says it in words (never colour alone). */
const MAP_LEGEND: LegendItem[] = [
  { key: "verified", label: STATE.verified.label.toLowerCase(), shape: "circle", color: "proof" },
  { key: "issue", label: STATE.issue.label.toLowerCase(), shape: "triangle", color: "critical" },
  { key: "missed", label: STATE.missed.label.toLowerCase(), shape: "diamond", color: "critical" },
  { key: "not_visited", label: STATE.not_visited.label.toLowerCase(), shape: "ring", color: "muted" }
];
const CHECK_TEXT = { display: "no display", skus: "SKUs missing", price: "price tag wrong" } as const;
const ACTION_LABEL = { escalate: "Escalated", nudge: "Nudged", replan: "Re-plan", none: "No action" } as const;

const promotionLink = (id: string) => `${recordHref("trade", "promotion", id) ?? pagePath("trade", "promotions")}?tab=execution`;

function EvidenceMap({ m }: { m: ExecutionPromotion }) {
  const groups = storesByCity(m.stores);
  const points = storeMapPoints(m.stores);
  return (
    <div className="space-y-3">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <StoreMap points={points} legend={MAP_LEGEND} title={`Store map: ${m.promotion.name}`} legendLabel={`Stores for ${m.promotion.name}: ${legendSentence(points, MAP_LEGEND)}`} />
        <section aria-label="Stores by city" className="min-w-0 space-y-3">
          {groups.map((g) => (
            <section key={g.city} aria-label={`${g.city}: ${g.verified} of ${g.stores.length} verified`} className="min-w-0 space-y-1.5">
              <h4 className="flex items-baseline justify-between gap-2 text-xs font-semibold text-muted">
                <span>{g.city}</span>
                <span className="font-normal tabular-nums">
                  {g.verified} of {g.stores.length} verified
                </span>
              </h4>
              <ul className={cn("grid gap-1.5", g.stores.length > 1 && "sm:grid-cols-2")}>
                {g.stores.map((c) => (
                  <StoreRow key={c.storeId} c={c} />
                ))}
              </ul>
            </section>
          ))}
        </section>
      </div>
    </div>
  );
}

function StoreRow({ c }: { c: StoreCell }) {
  return (
    <li className={cn("min-w-0 rounded-control border px-2.5 py-1.5", c.state === "verified" ? "border-border" : c.state === "not_visited" ? "border-border bg-surface" : "border-critical/30 bg-critical-soft")}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">{c.name.replace(/^Palmgate |^Souqline |^Dunefresh /, "")}</span>
        <StatusChip tone={STATE[c.state].tone}>{c.state === "issue" && c.checks.length > 0 ? c.checks.map((k) => CHECK_TEXT[k]).join(", ") : STATE[c.state].label}</StatusChip>
      </div>
      <p className="truncate text-xs text-muted tabular-nums">
        {c.photo !== null ? `Photo ${formatDateTime(c.photo.capturedAt)}` : c.nextVisitAt !== null ? `Visit planned ${formatDateTime(c.nextVisitAt)}` : "No visit planned"}
        {c.simulated && " · simulated"}
      </p>
    </li>
  );
}

function Issues({ m, people }: { m: ExecutionPromotion; people: Person[] }) {
  if (m.issues.length === 0) return <p className="text-sm text-muted">No open issues: every store has a verified photo.</p>;
  return (
    <ul aria-label={`Open issues on ${m.promotion.name}`} className="space-y-2">
      {m.issues.map((i) => (
        <li key={`${i.storeId}-${i.kind}`} className={cn("space-y-1.5 rounded-control border px-3 py-2", i.kind === "not_visited" ? "border-border" : "border-critical/30")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{i.storeName}</span>
            <StatusChip tone={i.kind === "not_visited" ? "neutral" : "critical"} icon={i.kind === "not_visited" ? undefined : <TriangleAlert aria-hidden />}>
              {i.label}
            </StatusChip>
          </div>
          {i.update !== null && (
            <div className="space-y-0.5 text-sm">
              <p>&ldquo;{i.update.text}&rdquo;</p>
              <p className="text-xs text-muted">
                {i.update.byName} · {formatDateTime(i.update.at)} · exception raised
                {i.update.issue?.owner != null && `, ${i.update.issue.owner} to fix`}
                {i.update.issue?.dueAt != null && ` by ${i.update.issue.dueAt.slice(11, 16)}`}
              </p>
            </div>
          )}
          {i.kind === "check" && i.update === null && <p className="text-xs text-muted">From the shelf photo; no update from the field yet.</p>}
          {i.nextVisitAt !== null && <p className="text-xs text-muted tabular-nums">Visit planned {formatDateTime(i.nextVisitAt)}</p>}
          {i.kind === "not_visited" && i.nextVisitAt === null && <p className="text-xs text-muted">No visit planned yet.</p>}
          {i.photo !== null && i.kind === "check" && (
            <div className="max-w-56">
              <EvidenceCard evidence={i.photo} storeName={i.storeName} people={people} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Chaser({ m }: { m: ExecutionPromotion }) {
  const now = useNow();
  return (
    <div className="space-y-2 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <AgentChip name={AGENTS.evidence_chaser.name} kind="rules" />
        <span className="text-xs text-muted">checked now against the demo clock · counts usable photos only</span>
      </p>
      {!m.chaser.enabled ? (
        <p className="text-muted">Switched off in the Agent console.</p>
      ) : m.chaser.lines.length === 0 ? (
        <p className="text-muted">Nothing to chase: every store has a usable photo or a visit in time.</p>
      ) : (
        <ul aria-label="Evidence Chaser nudges" className="space-y-1.5">
          {m.chaser.lines.map((l) => (
            <li key={l.storeId} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2">
              <StatusChip tone={l.action === "escalate" ? "critical" : "attention"}>{ACTION_LABEL[l.action]}</StatusChip>
              <span>
                <span className="font-medium">{l.storeName}</span>: {l.reason} <span className="text-muted">Pinned on {l.who}&apos;s Today.</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {m.chaser.escalatedTo !== null && <p className="text-critical-ink">Escalated to Trade Marketing: no proof {formatDays(m.chaser.daysLeft)} before the window closes.</p>}
      {m.runs.length > 0 && (
        <ul aria-label="Logged Evidence Chaser runs" className="space-y-1 border-t border-border pt-2 text-xs text-muted">
          {m.runs.map((r) => (
            <li key={r.id}>
              {r.note} · {relativeTime(r.at, now)} (at the time of the run)
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PromotionBlock({ m, people }: { m: ExecutionPromotion; people: Person[] }) {
  const p = m.promotion;
  return (
    <article aria-label={`Execution: ${p.name}`} className="space-y-4 rounded-panel border border-border p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={promotionLink(p.id)} className="text-md font-semibold hover:text-primary">
            {p.name}
          </Link>
          <p className="text-xs text-muted">
            <span className="font-mono">{p.id}</span> · {m.partnerName} · {formatDate(p.start)} to {formatDate(p.end)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {m.simulatedPhotos > 0 && <StatusChip>{`${m.simulatedPhotos} simulated photos`}</StatusChip>}
          <StatusChip tone={m.daysLeft <= 7 ? "attention" : "neutral"}>{formatDays(m.daysLeft)} left</StatusChip>
        </div>
      </header>
      <section aria-label="Live status" className="space-y-2 rounded-control bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <ProofMark verified={m.status.verifiedStoreIds.length} total={m.status.total} blocked={m.status.issues.length} size={24} />
          <RulesChip label="Live status by rules" />
        </div>
        <p className="text-lg font-semibold" data-testid="live-status">
          {m.status.text}
        </p>
        {m.gate !== null && (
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
        )}
      </section>
      <Panel title="Evidence map">
        <EvidenceMap m={m} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Issues">
          <Issues m={m} people={people} />
        </Panel>
        <div className="min-w-0 space-y-4">
          <Panel title="Evidence Chaser">
            <Chaser m={m} />
          </Panel>
          {m.updates.length > 0 && (
            <Panel title="From the field">
              <ul aria-label="Field updates" className="space-y-2 text-sm">
                {m.updates.slice(0, 5).map((u) => (
                  <li key={u.at + u.text}>
                    <p>&ldquo;{u.text}&rdquo;</p>
                    <p className="text-xs text-muted">
                      {u.byName} at {u.storeName} · {formatDateTime(u.at)}
                      {u.issue !== null && " · exception raised"}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
      {m.photos.length > 0 && (
        <section aria-label="Latest shelf photos" className="space-y-2">
          <h3 className="text-sm font-semibold">Latest shelf photos</h3>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {m.photos.slice(0, 4).map((x) => (
              <li key={x.evidence.id} className="min-w-0 space-y-1">
                <EvidenceCard evidence={x.evidence} storeName={x.storeName} people={people} />
                {x.simulated && <StatusChip>{SIMULATED_LABEL}</StatusChip>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/** Trade Marketing's Execution (Act 9): the live status of every promotion in market, with its proof store by store. */
export default function Execution() {
  const slice = useWorldSlice(EXECUTION_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: executionView(slice.data, asOf), people: slice.data.people }), [slice.data, asOf]);
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <ScreenHeader title="Execution" meta="Promotions in market: proof by store, checked now against the demo clock" />
      <FastForwardCard />
      <Loaded slice={{ ...slice, data: view }} label="Execution" skeleton={<PageSkeleton />}>
        {({ v, people }) => (
          <div className="space-y-5">
            <StatStrip
              label="Execution figures"
              stats={[
                { label: "In market now", value: String(v.stats.inMarket) },
                { label: "Stores verified", value: `${v.stats.verified} of ${v.stats.stores}`, note: "with a usable shelf photo" },
                { label: "Open issues", value: String(v.stats.issues), note: "shelf checks and missed visits" },
                { label: "Not yet visited", value: String(v.stats.notVisited) }
              ]}
            />
            {v.promotions.length === 0 ? (
              <EmptyState icon={<StoreIcon />} title="No promotion is in market today" body="When an approved promotion's window opens, its stores, photos and issues show here with a live status." />
            ) : (
              v.promotions.map((m) => <PromotionBlock key={m.promotion.id} m={m} people={people} />)
            )}
            <ProofQueue />
          </div>
        )}
      </Loaded>
    </div>
  );
}
