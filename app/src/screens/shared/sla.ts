// The dispute SLA clock (Rules): how long until the reply is due, as words and a tone. Never colour alone.
import { formatDays } from "@/lib/format";
import { DAY_MS } from "@/lib/time";

export interface SlaClock {
  label: string;
  tone: "neutral" | "attention" | "critical";
  /** Negative once overdue. */
  daysLeft: number;
}

/** Attention from two days before the due time, critical once it has passed. */
export function slaClock(dueAt: string, asOf: string): SlaClock {
  const left = (Date.parse(dueAt) - Date.parse(asOf)) / DAY_MS;
  if (left < 0) {
    const d = Math.ceil(-left);
    return { label: `Overdue by ${formatDays(d)}`, tone: "critical", daysLeft: left };
  }
  if (left < 1) return { label: "Due in under a day", tone: "attention", daysLeft: left };
  const d = Math.floor(left);
  return { label: `Due in ${formatDays(d)}`, tone: left <= 2 ? "attention" : "neutral", daysLeft: left };
}
