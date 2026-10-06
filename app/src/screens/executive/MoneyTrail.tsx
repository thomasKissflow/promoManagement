import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Scale } from "lucide-react";
import { pagePath } from "@/app/roles";
import { formatAed } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { BarList } from "@/ui/charts/BarList";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { PARK_TONE, SIMULATED_ERP } from "../shared/postingDocs.logic";
import { MONEY_TRAIL_KEYS, moneyTrailHeadline, moneyTrailView, postingTrail, type MoneyTrailClaimRow, type MoneyTrailView, type PostingTrail } from "./moneyTrail.logic";

const claimLink = (id: string) => recordHref("executive", "claim", id) ?? pagePath("executive", "money-trail");
const STATUS_TONE = { open: "attention", closed: "proof", void: "neutral" } as const;

function Funnel({ v }: { v: MoneyTrailView }) {
  return (
    <div className="space-y-3">
      <p className="text-base font-medium">{moneyTrailHeadline(v)}</p>
      <BarList
        label="Committed to posted, by stage"
        emphasisKey="committed"
        data={v.stages.map((s) => ({ key: s.key, label: s.label, value: s.amount, display: formatAed(s.amount, { compact: true }), note: s.note }))}
      />
      <p className="text-xs text-muted">Each stage is computed now from the records: committed envelope budgets, retailer claims received, the amounts accepted or currently disputed, and the credit notes posted (a round reversed before posting, or still parked at posting approval, is not counted). Stages are not subsets of one another (a claim can be validated and posted in the same period).</p>
    </div>
  );
}

function ClaimsTable({ v }: { v: MoneyTrailView }) {
  const navigate = useNavigate();
  if (v.claims.length === 0) return <EmptyState title="No claims on record" body="Retailer debit notes and claims appear here once the agents or a person reads one." />;
  return (
    <DataTable<MoneyTrailClaimRow>
      caption="Claims: claimed, validated and disputed by retailer and promotion"
      rows={v.claims}
      rowKey={(c) => c.id}
      onRowClick={(c) => navigate(claimLink(c.id))}
      rowLabel={(c) => `Open claim ${c.id} from ${c.partnerName}`}
      columns={[
        {
          key: "id",
          header: "Claim",
          cell: (c) => (
            <span className="block min-w-0">
              <span className="block truncate font-mono text-xs">{c.id}</span>
              <span className="block truncate text-sm">{c.partnerName}</span>
            </span>
          )
        },
        { key: "promotion", header: "Promotion", hideOnMobile: true, cell: (c) => <span className="truncate">{c.promotionName ?? "Not identified"}</span> },
        { key: "claimed", header: "Claimed", align: "end", cell: (c) => <span className="whitespace-nowrap font-medium">{formatAed(c.claimed)}</span> },
        { key: "validated", header: "Validated", align: "end", hideOnMobile: true, cell: (c) => <span className="whitespace-nowrap">{formatAed(c.validated)}</span> },
        { key: "disputed", header: "Disputed", align: "end", hideOnMobile: true, cell: (c) => <span className="whitespace-nowrap">{formatAed(c.disputed)}</span> },
        { key: "status", header: "Status", align: "end", cell: (c) => <StatusChip tone={STATUS_TONE[c.status]}>{c.statusLabel}</StatusChip> }
      ]}
    />
  );
}

function Postings({ t }: { t: PostingTrail }) {
  if (t.rounds.length === 0) return <p className="p-4 text-sm text-muted">No posting round yet.</p>;
  return (
    <div>
      <p className="border-b border-border px-4 py-2 text-sm">
        <span className="font-medium">{formatAed(t.posted, { fils: true })} posted</span>
        <span className="text-muted">
          {" "}
          over {t.activities} activities · {formatAed(t.parked, { fils: true })} parked · {formatAed(t.reversed, { fils: true })} reversed before posting (nothing posted) · {SIMULATED_ERP}
        </span>
      </p>
      <ul aria-label="Posting rounds" className="divide-y divide-border">
        {t.rounds.map((r) => (
          <li key={r.setId} className="space-y-1 px-4 py-2.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="min-w-0">
                <span className="font-medium">{r.activityName}</span>
                <span className="text-muted"> · {r.round}</span> <span className="font-mono text-xs text-muted">{r.setId}</span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                {r.preRebase && <StatusChip>Pre-rebase</StatusChip>}
                <StatusChip tone={PARK_TONE[r.status]}>{r.statusLabel}</StatusChip>
                <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.gross, { fils: true })}</span>
              </span>
            </div>
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums">
              {r.documents.map((d) => (
                <span key={d.label}>
                  {d.label} {formatAed(d.amount, { fils: true })}
                </span>
              ))}
            </p>
            {r.note !== null && <p className="text-xs text-muted">{r.note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Executive · Money trail (analytics, depth): where the trade money went, committed to posted, computed by rules. */
export default function MoneyTrail() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(MONEY_TRAIL_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : moneyTrailView(slice.data)), [slice.data]);
  const trail = useMemo(() => (slice.data === undefined ? undefined : postingTrail(slice.data)), [slice.data]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Where did the trade money go?"
        meta="Committed budgets through to what was claimed, validated, disputed or caught, and posted"
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="Computed by rules" />
          </>
        }
      />
      <Loaded slice={state} label="Money trail figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Money trail figures"
            stats={v.stages.map((s) => ({ label: s.label, value: formatAed(s.amount, { compact: true }), note: s.note }))}
          />
        )}
      </Loaded>
      <Panel title="Committed to posted" actions={<RulesChip label="Envelope and claim engines" />}>
        <Loaded slice={state} label="The money trail" skeleton={<Skeleton className="h-40 w-full" />}>
          {(v) => <Funnel v={v} />}
        </Loaded>
      </Panel>
      <Panel title="Postings by round" bodyClassName="p-0" actions={<StatusChip>{SIMULATED_ERP}</StatusChip>}>
        <Loaded slice={{ ...slice, data: trail }} label="Postings" skeleton={<Skeleton className="m-4 h-40" />}>
          {(t) => <Postings t={t} />}
        </Loaded>
      </Panel>
      <Panel title="Claims" bodyClassName="p-0" actions={<Scale aria-hidden className="size-4 text-muted" />}>
        <Loaded slice={state} label="Claims" skeleton={<Skeleton className="m-4 h-48" />}>
          {(v) => <ClaimsTable v={v} />}
        </Loaded>
      </Panel>
    </div>
  );
}
