import { useMemo } from "react";
import { Link } from "react-router-dom";
import { BellRing, CircleCheck, Clock } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath, recordPath } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { PartnerDisputeList } from "./PartnerDisputeList";
import { RETAIL_KEYS, retailDeskView, type RetailDeskView } from "./retail.logic";

function NeedsResponse({ v }: { v: RetailDeskView }) {
  const nothing = v.awaiting.length === 0 && v.termsToAccept.length === 0 && v.readiness.length === 0;
  if (nothing) return <EmptyState icon={<CircleCheck />} title="Nothing needs your response" body="Terms, store quantities and disputes that need you appear here with their deadlines." />;
  return (
    <div className="space-y-5">
      {v.awaiting.length > 0 && (
        <section aria-label="Disputes awaiting your reply" className="space-y-2">
          <h3 className="text-sm font-semibold">Disputes awaiting your reply</h3>
          <PartnerDisputeList disputes={v.awaiting} />
        </section>
      )}
      {v.readiness.length > 0 && (
        <section aria-label="Store quantities to confirm" className="space-y-2">
          <h3 className="text-sm font-semibold">Store quantities to confirm</h3>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.readiness.map((r) => (
              <li key={r.promotionId}>
                <Link to={recordPath("retail", "readiness", r.promotionId)} className="flex min-h-11 flex-wrap items-center gap-2 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0 flex-1 font-medium">{r.promotionName}</span>
                  <span className="text-sm text-muted">
                    {r.stores} {r.stores === 1 ? "store" : "stores"}
                  </span>
                  <StatusChip tone={r.countdown.tone} icon={r.phase === "reminder" ? <BellRing aria-hidden /> : <Clock aria-hidden />}>
                    {r.countdown.label}
                  </StatusChip>
                </Link>
                {r.phase === "reminder" && (
                  <p role="status" className="flex flex-wrap items-center gap-2 border-t border-border bg-attention-soft px-3 py-2 text-sm text-attention-ink">
                    <AgentChip name="Deadline Shepherd" kind="rules" /> Reminder: the window for {r.promotionName} closes within the hour. {r.stores === 1 ? "Confirm the last store or it locks unconfirmed." : `Confirm the ${r.stores} stores or they lock unconfirmed.`}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <AgentChip name="Deadline Shepherd" kind="rules" /> reminds you an hour before and locks the window at the deadline.
          </p>
        </section>
      )}
      {v.termsToAccept.length > 0 && (
        <section aria-label="Terms to accept" className="space-y-2">
          <h3 className="text-sm font-semibold">Terms to accept</h3>
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.termsToAccept.map((t) => (
              <li key={t.id}>
                <Link to={recordPath("retail", "terms", t.id)} className="flex min-h-11 items-center gap-2 px-3 py-2.5 hover:bg-surface">
                  <span className="min-w-0 flex-1 font-medium">{t.promotionName}</span>
                  <span className="font-mono text-xs text-muted">{t.id}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Claims({ v }: { v: RetailDeskView }) {
  return (
    <ul aria-label="Your recent claims" className="divide-y divide-border">
      {v.claims.map((c) => (
        <li key={c.claim.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-2.5 text-sm">
          <span className="min-w-0">
            <span className="block font-mono text-xs">{c.claim.id}</span>
            <span className="block text-xs text-muted">Received {formatDate(c.claim.receivedAt)}</span>
          </span>
          <span className="text-end">
            <span className="block whitespace-nowrap font-medium tabular-nums">{formatAed(c.claim.documentTotal)}</span>
            <span className="block text-xs text-muted">
              {c.disputed > 0 ? `${formatAed(c.disputed)} in dispute` : c.undecided > 0 ? `${formatAed(c.undecided)} under review` : c.claim.status === "closed" ? `${formatAed(c.settled)} settled` : `${formatAed(c.settled)} settled so far`}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The partner desk (Faisal): what needs his response, with deadlines, and where his claims stand (Act 3). */
export default function RetailDesk() {
  const slice = useWorldSlice(RETAIL_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : retailDeskView(slice.data, asOf, scopeFor(role, slice.data.people).partnerId ?? "")), [slice.data, asOf, role]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="What needs your response" meta={view === undefined ? "Loading your desk" : `${view.partnerName} · ${view.awaiting.length} ${view.awaiting.length === 1 ? "dispute" : "disputes"} awaiting your reply`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Awaiting your reply", value: String(v.awaiting.length), note: formatAed(v.awaiting.reduce((a, d) => a + d.dispute.amount, 0)), to: pagePath("retail", "disputes") },
              { label: "Settled with you", value: formatAed(v.settledTotal, { compact: true }), note: `${v.creditNotes} credit notes issued` },
              { label: "Terms to accept", value: String(v.termsToAccept.length), to: pagePath("retail", "terms") },
              { label: "Store quantities to confirm", value: String(v.readiness.reduce((a, r) => a + r.stores, 0)), to: pagePath("retail", "readiness") },
              { label: "Open claims", value: String(v.claims.filter((c) => c.claim.status === "open").length), to: pagePath("retail", "claims") }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <Panel title="Needs your response" className="lg:col-span-7">
          <Loaded slice={state} label="What needs your response" skeleton={<Skeleton className="h-40 w-full" />}>
            {(v) => <NeedsResponse v={v} />}
          </Loaded>
        </Panel>
        <Panel title="Your claims" className="lg:col-span-5" bodyClassName="p-0">
          <Loaded slice={state} label="Your claims" skeleton={<Skeleton className="m-4 h-40" />}>
            {(v) => <Claims v={v} />}
          </Loaded>
        </Panel>
      </div>
    </div>
  );
}
