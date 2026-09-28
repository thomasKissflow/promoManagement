import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { ISSUES_KEYS, issuesView, type IssueRow, type IssuesView } from "./issues.logic";

const visitHref = (id: string) => recordPath("field", "capture", id);

function IssueItem({ r }: { r: IssueRow }) {
  return (
    <li className="space-y-1.5 px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{r.storeName}</p>
          <p className="truncate text-xs text-muted">{r.promotionName}</p>
        </div>
        <StatusChip tone={r.resolved ? "proof" : "critical"} icon={r.resolved ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}>
          {r.resolved ? "Resolved" : r.label}
        </StatusChip>
      </div>
      <p className="text-sm">&ldquo;{r.text}&rdquo;</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="tabular-nums">
          {r.byName} · {formatDateTime(r.at)}
        </span>
        {r.owner !== null && <span>{r.owner} to fix</span>}
        {r.dueAt !== null && <span className="tabular-nums">by {formatDateTime(r.dueAt)}</span>}
      </div>
      {r.resolved && <p className="text-xs text-muted">A later photo shows {r.label.toLowerCase()} passing.</p>}
      <Link to={visitHref(r.visitId)} className="text-sm font-medium text-primary hover:underline">
        Open the visit
      </Link>
    </li>
  );
}

function Body({ v }: { v: IssuesView }) {
  const none = v.open.length === 0 && v.resolved.length === 0;
  return (
    <div className="space-y-4 p-4">
      <section aria-label="Open issues" className="space-y-2">
        <h2 className="text-sm font-semibold">
          Open <span className="font-normal text-muted">· {v.open.length}</span>
        </h2>
        {v.open.length === 0 ? (
          <p className="flex gap-2 rounded-panel border border-dashed border-border px-3 py-4 text-sm text-muted">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {none ? "No issues raised yet. An exception you raise on a visit's update appears here until a later photo shows it fixed." : "Nothing open: every raised issue has a passing photo now."}
          </p>
        ) : (
          <ul aria-label="Open issues" className="divide-y divide-border rounded-panel border border-border">
            {v.open.map((r) => (
              <IssueItem key={r.key} r={r} />
            ))}
          </ul>
        )}
      </section>
      {v.resolved.length > 0 && (
        <details className="group rounded-panel border border-border">
          <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold hover:bg-surface">
            Resolved <span className="font-normal text-muted">· {v.resolved.length}</span>
          </summary>
          <ul aria-label="Resolved issues" className="divide-y divide-border border-t border-border">
            {v.resolved.map((r) => (
              <IssueItem key={r.key} r={r} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Joel's Issues (EXPERIENCE §4.6): execution exceptions his own updates raised, open ones on top, resolved ones collapsed. */
export default function Issues() {
  const slice = useWorldSlice(ISSUES_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : issuesView(slice.data, ROLE_PERSON[role], asOf)), [slice.data, role, asOf]);
  return (
    <Loaded
      slice={{ ...slice, data: view }}
      label="Issues"
      skeleton={
        <div className="space-y-3 p-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      }
    >
      {(v) => <Body v={v} />}
    </Loaded>
  );
}
