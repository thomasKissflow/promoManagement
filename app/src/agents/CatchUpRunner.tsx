// Mounts once inside the providers: when an internal user opens the app on a new Dubai day (the demo clock's day, so
// a fast-forward counts as a new morning), today's catch-up runs in the background. Once per browser per day; the
// runtime also skips it when someone else already ran today's. External users (principal, retail) never trigger it.
import { useEffect } from "react";
import { ROLES } from "@/app/roles";
import { useSession } from "@/app/session";
import { useAsOf } from "@/services/clock-context";
import { useAgentRuntime } from "./useAgentRuntime";

const MARK = (day: string) => `pg.catchup.${day}`;

function markedToday(day: string): boolean {
  try {
    return globalThis.sessionStorage?.getItem(MARK(day)) === "1";
  } catch {
    return false;
  }
}

function markToday(day: string): void {
  try {
    globalThis.sessionStorage?.setItem(MARK(day), "1");
  } catch {
    // No storage: the runtime's own "today's already ran" check still stops a repeat once any agent logged a run.
  }
}

export function CatchUpRunner() {
  const { role } = useSession();
  const runtime = useAgentRuntime();
  const day = useAsOf().slice(0, 10);
  const internal = ROLES[role].side !== "external";
  useEffect(() => {
    if (!internal || markedToday(day)) return;
    markToday(day);
    void runtime.catchUp().catch(() => undefined);
  }, [internal, day, runtime]);
  return null;
}
