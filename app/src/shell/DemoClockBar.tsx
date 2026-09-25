import { CalendarClock } from "lucide-react";
import { formatDate } from "@/lib/format";
import { toDubaiIso } from "@/lib/time";
import { useClock, useNow } from "@/services/clock-context";

/**
 * On every screen while the demo clock is fast-forwarded (STORYLINE time model: the fast-forward is a visible demo
 * control, never hidden). The presenter moves the clock from Today or Execution (Act 9) and, in 2F, the guided demo.
 */
export function DemoClockBar() {
  const now = useNow();
  const ff = useClock()?.fastForwardMs() ?? 0;
  if (ff <= 0) return null;
  return (
    <p role="status" aria-label="Demo clock" className="flex shrink-0 items-center gap-2 border-b border-attention/40 bg-attention-soft px-4 py-1 text-xs font-medium text-attention-ink">
      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">Demo clock: fast-forwarded to {formatDate(toDubaiIso(now))}</span>
    </p>
  );
}
