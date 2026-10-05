// Shared pieces for the trade activity on the new spine (rebase T2.4): the approval route with names and reasons, the
// spine from PG Stage Map, the SLA chip and the "acting as" note of the one-account demo.
import { Ban, Check, Clock, UserRoundCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { StatusChip } from "@/ui/StatusChip";
import type { ActingAs, ActivityRouteView, SlaView, SpineStep } from "./activity.logic";

/** The approval route: each step with who, the position, why it runs and who decided. */
export function RouteList({ route, label = "Approval route" }: { route: ActivityRouteView; label?: string }) {
  return (
    <ol aria-label={label} className="space-y-0">
      {route.steps.map((s, i) => (
        <li key={s.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          <span className="flex flex-col items-center">
            <span
              aria-hidden
              className={cn(
                "grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums",
                s.state === "done" && "bg-proof text-on-primary",
                s.state === "current" && "bg-primary text-on-primary ring-4 ring-primary-soft",
                s.state === "next" && "bg-surface text-muted ring-1 ring-border",
                s.state === "blocked" && "bg-critical-soft text-critical-ink ring-1 ring-critical/40"
              )}
            >
              {s.state === "done" ? <Check className="size-3.5" /> : s.state === "blocked" ? <Ban className="size-3.5" /> : i + 1}
            </span>
            {i < route.steps.length - 1 && <span aria-hidden className="my-1 w-px flex-1 bg-border" />}
          </span>
          <span className="min-w-0 pb-4 text-sm">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{s.label}</span>
              {s.state === "current" && <StatusChip tone="primary">{s.key === "submit" ? "You are here" : "Now"}</StatusChip>}
              {s.state === "done" && <StatusChip tone="proof">Done</StatusChip>}
              {s.state === "blocked" && <StatusChip tone="critical">Blocked</StatusChip>}
            </span>
            <span className="block">
              {s.who}
              <span className="text-muted"> · {s.role}</span>
            </span>
            {s.why !== "" && <span className="block text-xs text-muted">{s.why}</span>}
            {s.decided !== null && <span className="block text-xs text-proof">{s.decided}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The activity's spine (PG Stage Map spine stages): done, current, to come. */
export function ActivitySpine({ steps, label = "Activity spine" }: { steps: SpineStep[]; label?: string }) {
  return (
    <ol className="flex w-full gap-1" aria-label={label}>
      {steps.map((s) => (
        <li key={s.key} className="min-w-0 flex-1">
          <span className="sr-only">{`${s.label}: ${s.state === "current" ? "current stage" : s.state}`}</span>
          <span aria-hidden className={cn("block h-1.5 rounded-full", s.state === "done" && "bg-ink", s.state === "current" && "bg-primary", s.state === "future" && "bg-border")} />
          <span aria-hidden className={cn("mt-1.5 hidden truncate text-xs sm:block", s.state === "future" ? "text-muted" : "text-ink", s.state === "current" && "font-semibold text-primary")}>
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function SlaChip({ sla }: { sla: SlaView | null }) {
  if (sla === null) return null;
  return (
    <StatusChip tone={sla.tone} icon={<Clock aria-hidden />}>
      {sla.text}
    </StatusChip>
  );
}

/** Who this session acts as on the step, and the demo note when it is someone else's step (D30). */
export function ActingAsNote({ acting, className }: { acting: ActingAs | null; className?: string }) {
  if (acting === null) return null;
  return (
    <p className={cn("flex gap-2 rounded-panel border border-border bg-surface px-3 py-2 text-sm", className)}>
      <UserRoundCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0">
        <span className="block">
          Acting as <span className="font-medium">{acting.name}</span> · {acting.holds.toLowerCase()}
        </span>
        {acting.note !== null && <span className="block text-xs text-muted">{acting.note}</span>}
      </span>
    </p>
  );
}
