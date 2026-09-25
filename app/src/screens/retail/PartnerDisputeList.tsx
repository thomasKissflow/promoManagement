import { Link } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { cn } from "@/lib/cn";
import { formatAed } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import { DISPUTE_STATUS_LABEL } from "../shared/labels";
import { recordHref } from "../shared/links";
import type { PartnerDispute } from "./retail.logic";

/** The partner's disputes, awaiting-reply first; big rows so they work one-handed on a phone. */
export function PartnerDisputeList({ disputes, selectedId }: { disputes: PartnerDispute[]; selectedId?: string }) {
  return (
    <ul aria-label="Your disputes" className="divide-y divide-border rounded-panel border border-border">
      {disputes.map(({ dispute: d, subject, clock, awaitingReply }) => (
        <li key={d.id}>
          <Link
            to={recordHref("retail", "dispute", d.id) ?? pagePath("retail", "disputes")}
            aria-current={selectedId === d.id ? "page" : undefined}
            className={cn("grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface", selectedId === d.id && "bg-primary-soft")}
          >
            <span className="min-w-0">
              <span className="block font-medium sm:truncate">{subject}</span>
              <span className="block truncate font-mono text-xs text-muted">{d.id}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-semibold tabular-nums">{formatAed(d.amount)}</span>
              {awaitingReply ? <StatusChip tone="attention">Awaiting your reply</StatusChip> : <StatusChip tone={d.status === "resolved" || d.status === "written_off" ? "proof" : "neutral"}>{DISPUTE_STATUS_LABEL[d.status]}</StatusChip>}
            </span>
            {clock !== null && awaitingReply && <span className="col-span-2 text-xs text-muted">{clock.label}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
