// Pure copy and control helpers behind /dev/data, kept out of the component so they can be unit tested.
import { formatDays } from "@/lib/format";
import { DAY_MS } from "@/lib/time";

/** Past this many days from DEMO_DESIGN_NOW the seeded story starts to look stale (weekdays, "last week"). */
export const REANCHOR_AFTER_DAYS = 21;

const wholeDays = (ms: number) => Math.round(ms / DAY_MS);

/** The demo clock readout: "world shifted by 1 day · fast-forward 3 days". */
export function clockReadout(worldOffsetMs: number, fastForwardMs: number): { shifted: string; fastForward: string } {
  return { shifted: formatDays(wholeDays(worldOffsetMs)), fastForward: formatDays(wholeDays(fastForwardMs)) };
}

/** A warning once the world offset passes REANCHOR_AFTER_DAYS, otherwise null. */
export function reanchorWarning(worldOffsetMs: number): string | null {
  const days = Math.abs(wholeDays(worldOffsetMs));
  return days > REANCHOR_AFTER_DAYS ? `The demo world is ${formatDays(days)} from its design date; re-anchor DEMO_DESIGN_NOW before a demo.` : null;
}

/** Runs a task behind a busy flag that always clears, even when the task throws. */
export async function withBusy(setBusy: (busy: boolean) => void, task: () => Promise<void>): Promise<void> {
  setBusy(true);
  try {
    await task();
  } finally {
    setBusy(false);
  }
}
