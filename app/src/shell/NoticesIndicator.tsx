// In-app notices from the notification log (rebase T2.4, design v2 §3.8): what the notification rules sent to this
// role's people, newest first. Email is simulated and lands in the same log, labelled as such.
import * as Popover from "@radix-ui/react-popover";
import { Bell } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { scopeFor } from "@/app/identity";
import { useSession } from "@/app/session";
import { relativeTime } from "@/lib/format";
import { useNow } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { StatusChip } from "@/ui/StatusChip";
import { noticesFor } from "@/screens/shared/activity.logic";
import { recordHref } from "@/screens/shared/links";

export function NoticesIndicator() {
  const { role } = useSession();
  const now = useNow();
  const slice = useWorldSlice(["notificationLog", "people"] as const);
  const notices = useMemo(() => {
    if (slice.data === undefined) return [];
    const scope = scopeFor(role, slice.data.people);
    const org = scope.principalId ?? scope.partnerId ?? null;
    return noticesFor(slice.data, role, org);
  }, [slice.data, role]);
  const label = notices.length === 0 ? "Notices: none" : `Notices: ${notices.length}`;
  return (
    <Popover.Root>
      <Popover.Trigger className="relative inline-flex h-7 items-center gap-1.5 rounded-control border border-border px-2 text-sm hover:bg-surface" aria-label={label}>
        <Bell className="size-3.5" aria-hidden />
        {notices.length > 0 && <span className="rounded-[4px] bg-primary px-1 text-[11px] font-semibold leading-4 text-on-primary tabular-nums">{notices.length}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} aria-label="Notices" className="z-50 max-h-[70vh] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-panel border border-border bg-bg p-3 text-sm text-ink shadow-popover">
          <p className="font-medium">Notices for this role</p>
          <p className="mt-0.5 text-xs text-muted">From the notification rules, written to the notification log with each move. Email is simulated.</p>
          {notices.length === 0 ? (
            <p className="mt-3 text-muted">Nothing yet. Submits, approvals, send-backs and escalations land here.</p>
          ) : (
            <ul aria-label="Notices" className="mt-2 divide-y divide-border">
              {notices.map(({ entry, forName }) => {
                const href = recordHref(role, "decision", entry.record.id) ?? recordHref(role, "promotion", entry.record.id);
                return (
                  <li key={entry.id} className="space-y-0.5 py-2">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{href !== null ? <Popover.Close asChild><Link to={href} className="hover:underline">{entry.subject}</Link></Popover.Close> : entry.subject}</span>
                      <StatusChip>{entry.channel === "email" ? "Email · simulated" : "In-app"}</StatusChip>
                    </span>
                    <span className="block text-muted">{entry.body}</span>
                    <span className="block text-xs text-muted tabular-nums">
                      For {forName} · {relativeTime(entry.at, now)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
