import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, Store as StoreIcon, TriangleAlert } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { formatDateTime, formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { STORES_KEYS, storesView, type StoreRow } from "./stores.logic";

const visitHref = (id: string) => recordPath("field", "capture", id);

function StoreItem({ r }: { r: StoreRow }) {
  const body = (
    <div className="min-w-0 flex-1 space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{r.name}</p>
          <p className="text-xs text-muted">{r.area}</p>
        </div>
        {r.openIssues > 0 && (
          <StatusChip tone="critical" icon={<TriangleAlert aria-hidden />}>
            {r.openIssues} open
          </StatusChip>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="tabular-nums">{r.lastVisitAt === null ? "Not visited yet" : `Last visit ${formatDateTime(r.lastVisitAt)}`}</span>
        {r.nextVisitAt !== null && (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <CalendarClock className="size-3" aria-hidden /> Next {formatDateTime(r.nextVisitAt)}
          </span>
        )}
      </div>
      <p className="text-xs text-muted">
        {r.live === null ? "No live promotion at this store today" : `${r.live.verified} of ${r.live.total} live ${r.live.total === 1 ? "promotion" : "promotions"} verified (${formatPct(r.live.verified / r.live.total)})`}
      </p>
    </div>
  );
  if (r.todayVisitId === null) {
    return <li className="px-3 py-3">{body}</li>;
  }
  return (
    <li>
      <Link to={visitHref(r.todayVisitId)} className={cn("flex items-start gap-2 px-3 py-3 hover:bg-surface")} aria-label={`${r.name}: open today's visit`}>
        {body}
      </Link>
    </li>
  );
}

function Body({ rows }: { rows: StoreRow[] }) {
  if (rows.length === 0) return <EmptyState icon={<StoreIcon />} title="No stores yet" body="Stores you have a visit on record for appear here." className="m-4" />;
  const today = rows.filter((r) => r.todayVisitId !== null).length;
  return (
    <div className="space-y-3 p-4">
      <h2 className="text-sm font-semibold">Your route</h2>
      <p className="text-sm text-muted">
        {rows.length} {rows.length === 1 ? "store" : "stores"} on your route{today > 0 ? ` · ${today} with a visit today` : ""}
      </p>
      <ul aria-label="Stores" className="divide-y divide-border rounded-panel border border-border">
        {rows.map((r) => (
          <StoreItem key={r.storeId} r={r} />
        ))}
      </ul>
    </div>
  );
}

/** Joel's Stores (EXPERIENCE §4.6): the stores he covers, his visit history, open issues and live-promotion proof. */
export default function Stores() {
  const slice = useWorldSlice(STORES_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : storesView(slice.data, ROLE_PERSON[role], asOf)), [slice.data, role, asOf]);
  return (
    <Loaded
      slice={{ ...slice, data: view }}
      label="Stores"
      skeleton={
        <div className="space-y-3 p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      }
    >
      {(rows) => <Body rows={rows} />}
    </Loaded>
  );
}
