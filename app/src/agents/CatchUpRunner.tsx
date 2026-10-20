// Mounts once inside the providers: when an internal user opens the app on a new Dubai day (the demo clock's day, so
// a fast-forward counts as a new morning), today's catch-up runs in the background. Once per browser per day; the
// runtime also skips it when someone else already ran today's. External users (principal, retail) never trigger it.
// The Rebate Accruer follows it: on the first catch-up after a period ends it accrues that period (Phase 5).
import { useEffect } from "react";
import { ROLE_PERSON } from "@/app/identity";
import { ROLES } from "@/app/roles";
import { useServices } from "@/services/provider";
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
  const services = useServices();
  const day = useAsOf().slice(0, 10);
  const internal = ROLES[role].side !== "external";
  useEffect(() => {
    if (!internal || markedToday(day)) return;
    markToday(day);
    void runtime.catchUp().catch(() => undefined).then(() =>
      // The Rebate Accruer (rebase Phase 5, Rules): the first catch-up after a period ends accrues it; nothing is written
      // when nothing is due, so later catch-ups of the month leave it alone.
      services.agreements.runAccruer({ byPersonId: ROLE_PERSON[role], trigger: "catch_up" }).catch(() => undefined)
    );
  }, [internal, day, runtime, services, role]);
  return null;
}
