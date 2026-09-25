import { CalendarClock, History } from "lucide-react";
import { useSession } from "@/app/session";
import { formatDate } from "@/lib/format";
import { toDubaiIso } from "@/lib/time";
import { useClock, useNow } from "@/services/clock-context";
import { useDemoClock } from "@/services/provider";
import { Button } from "@/ui/Button";

/**
 * On every screen while the demo clock is fast-forwarded (STORYLINE time model: the fast-forward is a visible demo
 * control, never hidden). The presenter moves the clock from Today or Execution (Act 9) and, in 2F, the guided demo.
 * The presenter also gets a reset here, so they can return to real time from whatever screen the demo left them on,
 * not just the one with the fast-forward control.
 */
export function DemoClockBar() {
  const now = useNow();
  const ff = useClock()?.fastForwardMs() ?? 0;
  const { presenter } = useSession();
  const clock = useDemoClock();
  if (ff <= 0) return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-attention/40 bg-attention-soft px-4 py-1 text-xs font-medium text-attention-ink">
      <p role="status" aria-label="Demo clock" className="flex min-w-0 flex-1 items-center gap-2">
        <CalendarClock className="size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">Demo clock: fast-forwarded to {formatDate(toDubaiIso(now))}</span>
      </p>
      {presenter && (
        <Button size="sm" variant="ghost" icon={<History />} className="shrink-0 text-attention-ink hover:bg-attention/15" onClick={() => clock.reset()}>
          Back to real time
        </Button>
      )}
    </div>
  );
}
