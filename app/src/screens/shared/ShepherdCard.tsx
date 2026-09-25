import { BellRing, Clock, Lock, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useClock, useNow } from "@/services/clock-context";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { durationText, type ShepherdView } from "./readiness.logic";

const MAX_NAMES = 6;

/** The Deadline Shepherd (G8, Rules) on one readiness window: its countdown, its three steps, and what it did, run now. */
export function ShepherdCard({ s, className }: { s: ShepherdView; className?: string }) {
  useNow();
  const ff = useClock()?.fastForwardMs() ?? 0;
  const steps = [
    { key: "open", label: "Lists stores that have not confirmed", at: "Now, until the reminder" },
    { key: "reminder", label: `Reminds ${s.reminderHours === 1 ? "an hour" : `${s.reminderHours} hours`} before`, at: s.remindAt !== null ? formatDateTime(s.remindAt) : "" },
    { key: "locked", label: "Locks the window and escalates a missing tier A store", at: s.deadline !== null ? formatDateTime(s.deadline) : "" }
  ] as const;
  const current = s.phase === "complete" || s.phase === "off" ? -1 : steps.findIndex((x) => x.key === s.phase);
  const names = s.nonResponders.length > MAX_NAMES ? `${s.nonResponders.slice(0, MAX_NAMES).join(", ")} and ${s.nonResponders.length - MAX_NAMES} more` : s.nonResponders.join(", ");
  return (
    <section aria-label="Deadline Shepherd" className={cn("min-w-0 space-y-3 rounded-panel border border-border bg-bg p-4", s.phase === "reminder" && "border-attention/50", s.phase === "locked" && "border-critical/40", className)}>
      <header className="flex flex-wrap items-center gap-2">
        <AgentChip name="Deadline Shepherd" kind="rules" />
        <span className="text-xs text-muted">checked now against the demo clock</span>
      </header>
      <div className="flex items-start gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", s.phase === "locked" ? "bg-critical-soft text-critical-ink" : s.phase === "reminder" ? "bg-attention-soft text-attention-ink" : "bg-surface text-muted")} aria-hidden>
          {s.phase === "locked" ? <Lock className="size-4" /> : s.phase === "reminder" ? <BellRing className="size-4" /> : <Clock className="size-4" />}
        </span>
        <div className="min-w-0">
          {s.phase === "locked" ? (
            <p className="text-lg font-semibold">Window locked</p>
          ) : s.phase === "complete" ? (
            <p className="text-lg font-semibold">Every store confirmed</p>
          ) : (
            <p className="text-lg font-semibold tabular-nums">{s.countdown.left} left</p>
          )}
          <p className="text-sm text-muted">{s.deadline !== null ? `${s.phase === "locked" ? "Closed" : "Closes"} ${formatDateTime(s.deadline)} Dubai time` : "No deadline set"}</p>
        </div>
      </div>
      {s.phase === "reminder" && (
        <p role="status" className="rounded-control border border-attention/40 bg-attention-soft px-3 py-2 text-sm text-attention-ink">
          Reminder: {s.reasons[0]}
        </p>
      )}
      <ol aria-label="What the Deadline Shepherd does" className="space-y-1.5">
        {steps.map((x, i) => (
          <li key={x.key} aria-current={i === current ? "step" : undefined} className={cn("grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2 text-sm", i === current ? "text-ink" : "text-muted")}>
            <span className={cn("mt-1.5 size-2 rounded-full", i === current ? "bg-primary" : i < current ? "bg-muted" : "border border-border")} aria-hidden />
            <span className="min-w-0">
              <span className={cn("block", i === current && "font-medium")}>{x.label}</span>
              <span className="block text-xs tabular-nums text-muted">{x.at}</span>
            </span>
          </li>
        ))}
      </ol>
      {s.phase !== "reminder" && s.reasons.length > 0 && (
        <ul aria-label="The Shepherd's reasons" className="space-y-1 text-sm">
          {s.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {s.nonResponders.length > 0 && s.phase !== "complete" && (
        <p className="text-sm">
          <span className="text-muted">{s.phase === "locked" ? "Locked unconfirmed: " : "Not confirmed yet: "}</span>
          {names}
        </p>
      )}
      {s.escalation !== null && (
        <p role="status" className="flex items-start gap-2 rounded-control border border-critical/30 bg-critical-soft px-3 py-2 text-sm text-critical-ink">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {s.escalation}
        </p>
      )}
      {ff > 0 && (
        <p>
          <StatusChip tone="primary" icon={<Clock aria-hidden />}>
            Demo clock fast-forwarded {durationText(ff)}
          </StatusChip>
        </p>
      )}
    </section>
  );
}
