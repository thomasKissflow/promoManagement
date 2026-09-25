import { useMemo } from "react";
import { Link } from "react-router-dom";
import { BellRing, CalendarClock, Camera, CircleCheck, Clock, MapPin, Route } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { useSession } from "@/app/session";
import { AGENTS } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatDays } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { FastForwardCard } from "../shared/FastForwardCard";
import { SIMULATED_LABEL } from "../shared/fieldActivity.logic";
import { Loaded } from "../shared/Loaded";
import { TODAY_KEYS, todayView, type Nudge, type PhotoState, type VisitCard } from "./today.logic";

const visitHref = (id: string) => recordPath("field", "capture", id);
const hhmm = (iso: string) => iso.slice(11, 16);

const ACTION: Record<Nudge["action"], { label: string; tone: Tone }> = {
  escalate: { label: "Escalated", tone: "critical" },
  nudge: { label: "Nudge", tone: "attention" },
  replan: { label: "Re-plan", tone: "attention" },
  none: { label: "No action", tone: "neutral" }
};
const STATE: Record<VisitCard["state"], { label: string; tone: Tone }> = {
  done: { label: "Done", tone: "proof" },
  due: { label: "To do", tone: "primary" },
  planned: { label: "Planned", tone: "neutral" },
  missed: { label: "Missed", tone: "critical" }
};
const PHOTO: Record<PhotoState, string> = { verified: "Photo verified", issue: "Photo has an open issue", none: "No photo yet" };

function NudgeCard({ n, visits, upcoming }: { n: Nudge; visits: VisitCard[]; upcoming: VisitCard[] }) {
  const today = visits.find((c) => c.visit.id === n.visitId && c.state !== "done");
  const later = upcoming.find((c) => c.visit.id === n.visitId);
  return (
    <li className="space-y-1.5 px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{n.storeName}</p>
          <p className="truncate text-xs text-muted">{n.promotionName}</p>
        </div>
        <StatusChip tone={ACTION[n.action].tone}>{ACTION[n.action].label}</StatusChip>
      </div>
      <p className="text-sm">{n.reason}</p>
      {n.photoNote !== null && <p className="text-xs text-attention-ink">{n.photoNote}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {later !== undefined ? (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <CalendarClock className="size-3" aria-hidden /> Visit planned {formatDateTime(later.visit.scheduledFor)}
          </span>
        ) : (
          !/window closes/i.test(n.reason) && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="size-3" aria-hidden /> Window closes in {formatDays(n.daysLeft)}
            </span>
          )
        )}
        {today !== undefined ? (
          <Link to={visitHref(today.visit.id)} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            <Camera className="size-3" aria-hidden /> Start the visit
          </Link>
        ) : n.visitId !== null ? (
          <Link to={visitHref(n.visitId)} className="font-medium text-primary hover:underline">
            Open the visit
          </Link>
        ) : null}
      </div>
    </li>
  );
}

function VisitItem({ c, index }: { c: VisitCard; index: number | null }) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 px-3 py-3">
      <span className={cn("grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums", c.state === "done" ? "bg-proof-soft text-proof" : c.state === "due" ? "bg-primary text-on-primary" : "bg-surface text-muted")} aria-hidden>
        {c.state === "done" ? <CircleCheck className="size-4" /> : index === null ? <CalendarClock className="size-4" /> : index}
      </span>
      <div className="min-w-0 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold">{c.storeName}</p>
            <p className="text-xs text-muted">
              <span className="tabular-nums">{index === null ? formatDateTime(c.visit.scheduledFor) : hhmm(c.visit.scheduledFor)}</span> · {c.city} · {c.promotionName}
            </p>
          </div>
          <StatusChip tone={STATE[c.state].tone}>{STATE[c.state].label}</StatusChip>
        </div>
        <ul aria-label={`Tasks at ${c.storeName}`} className="space-y-0.5 text-sm">
          {c.tasks.map((t) => (
            <li key={t} className="flex gap-1.5">
              <span aria-hidden className={cn("mt-2 size-1.5 shrink-0 rounded-full", c.state === "done" ? "bg-proof" : "bg-border")} />
              <span className="min-w-0">{t}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusChip tone={c.photo === "verified" ? "proof" : c.photo === "issue" ? "attention" : "neutral"}>{PHOTO[c.photo]}</StatusChip>
          {c.simulated === "simulated" && <StatusChip>{SIMULATED_LABEL}</StatusChip>}
          {c.simulated === "planned" && <StatusChip>Planned by the demo fast-forward</StatusChip>}
        </div>
        {index !== null && (
          <Link to={visitHref(c.visit.id)} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-control px-3 text-sm font-medium", c.state === "due" ? "bg-primary text-on-primary hover:bg-primary-hover" : "border border-border hover:bg-surface")}>
            {c.state === "due" ? (
              <>
                <Camera className="size-4" aria-hidden /> Start the visit
              </>
            ) : (
              "Open the visit"
            )}
          </Link>
        )}
      </div>
    </li>
  );
}

function Body({ v }: { v: ReturnType<typeof todayView> }) {
  const done = v.visits.filter((c) => c.state === "done").length;
  return (
    <div className="space-y-4 p-4">
      <header>
        <h2 className="text-lg font-semibold">{formatDate(v.today)}</h2>
        <p className="text-sm text-muted">
          {v.visits.length === 0 ? "No visits planned today" : `${v.visits.length} ${v.visits.length === 1 ? "visit" : "visits"} today · ${done} done`}
        </p>
      </header>

      <section aria-label="Evidence Chaser" className="overflow-hidden rounded-panel border border-attention/40">
        <header className="flex flex-wrap items-center gap-2 border-b border-attention/30 bg-attention-soft px-3 py-2">
          <BellRing className="size-4 text-attention-ink" aria-hidden />
          <AgentChip name={AGENTS.evidence_chaser.name} kind="rules" />
          <span className="text-xs text-attention-ink">checked now against the demo clock</span>
        </header>
        {!v.chaserOn ? (
          <p className="px-3 py-3 text-sm text-muted">The Evidence Chaser is switched off in the Agent console.</p>
        ) : v.nudges.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted">{v.inMarket === 0 ? "No promotion is in market today, so there is no proof to chase." : "Every store on your list has a usable photo or a visit in time."}</p>
        ) : (
          <ul aria-label="Nudges" className="divide-y divide-border">
            {v.nudges.map((n) => (
              <NudgeCard key={`${n.promotionId}-${n.storeId}`} n={n} visits={v.visits} upcoming={v.upcoming} />
            ))}
          </ul>
        )}
        <p className="border-t border-border px-3 py-1.5 text-xs text-muted">Only a usable photo counts as proof: checked, taken at the store, and with every check passing.</p>
      </section>

      <section aria-label="Today's visits" className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Route className="size-4 text-muted" aria-hidden /> Today&apos;s route
        </h3>
        {v.visits.length === 0 ? (
          <EmptyState icon={<MapPin />} title="No visits today" body="Planned visits for your stores appear here in route order, with the promotion tasks at each store." />
        ) : (
          <ol className="divide-y divide-border rounded-panel border border-border">
            {v.visits.map((c, i) => (
              <VisitItem key={c.visit.id} c={c} index={i + 1} />
            ))}
          </ol>
        )}
      </section>

      {v.upcoming.length > 0 && (
        <section aria-label="Coming up" className="space-y-2">
          <h3 className="text-sm font-semibold">Coming up</h3>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.upcoming.map((c) => (
              <VisitItem key={c.visit.id} c={c} index={null} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Joel's Today (Act 9, phone-first): the Chaser's nudges pinned on top, then today's visits in route order. */
export default function Today() {
  const slice = useWorldSlice(TODAY_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : todayView(slice.data, ROLE_PERSON[role], asOf)), [slice.data, role, asOf]);
  return (
    <>
      <FastForwardCard className="m-4 mb-0" />
      <Loaded
        slice={{ ...slice, data: view }}
        label="Today"
        skeleton={
          <div className="space-y-3 p-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        }
      >
        {(v) => <Body v={v} />}
      </Loaded>
    </>
  );
}
