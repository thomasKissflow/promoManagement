import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { formatAed } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { cn } from "@/lib/cn";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { EnvelopeMeter, ENVELOPE_LEGEND } from "./EnvelopeMeter";
import { ENVELOPES_KEYS, envelopesView, type EnvelopeRow, type EnvelopesView } from "./envelopes.logic";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";

/** "under_review" → "Under review". */
const statusText = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/_/g, " ");

const envelopeLink = (id: string) => recordHref("finance", "envelope", id) ?? pagePath("finance", "envelopes");
const STATUS_TONE = { requested: "attention", approved: "proof", closed: "neutral" } as const;
const FILL_KEY: Record<string, string> = { settled: "bg-ink", claimed: "bg-ink/55", committed: "bg-primary", available: "bg-surface" };

function EnvelopesTable({ v }: { v: EnvelopesView }) {
  const navigate = useNavigate();
  if (v.rows.length === 0) return <EmptyState title="No envelopes on record" body="A brand owner's support envelope appears here once it is requested." />;
  return (
    <div className="space-y-3">
      <ul aria-label="Envelope bar key" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {ENVELOPE_LEGEND.map(([k, label]) => (
          <li key={k} className="flex items-center gap-1.5">
            <span className={cn("inline-block size-2 rounded-[2px] border border-border", FILL_KEY[k])} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
      <DataTable<EnvelopeRow>
        caption="Every envelope, by brand owner and period"
        rows={v.rows}
        rowKey={(r) => r.id}
        onRowClick={(r) => navigate(envelopeLink(r.id))}
        rowLabel={(r) => `Open ${r.name}`}
        columns={[
          {
            key: "name",
            header: "Envelope",
            cell: (r) => (
              <span className="block min-w-0">
                <span className="block truncate font-medium">{r.shortName}</span>
                <span className="block truncate text-xs text-muted">{r.principalName} · {r.periodText}</span>
              </span>
            )
          },
          { key: "cap", header: "Amount", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{formatAed(r.cap, { compact: true })}</span> },
          { key: "committed", header: "Committed", align: "end", cell: (r) => <span className="tabular-nums">{formatAed(r.committed, { compact: true })}</span> },
          { key: "spent", header: "Spent", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{formatAed(r.spent, { compact: true })}</span> },
          { key: "available", header: "Available", align: "end", cell: (r) => <span className="tabular-nums">{formatAed(r.available, { compact: true })}</span> },
          {
            key: "bar",
            header: "Utilisation",
            width: "9rem",
            cell: (r) => (
              <span className="flex flex-col gap-1">
                <EnvelopeMeter cap={r.cap} settled={r.spent} claimed={r.position.claimed} committed={r.committed} label={r.shortName} />
                <span className="text-xs text-muted tabular-nums">{r.utilisationPct}</span>
              </span>
            )
          },
          { key: "status", header: "Status", align: "end", hideOnMobile: true, cell: (r) => <StatusChip tone={STATUS_TONE[r.status]}>{statusText(r.status)}</StatusChip> }
        ]}
      />
    </div>
  );
}

/** Commercial Finance · Envelopes (directory, depth): every support envelope, its position and its utilisation bar. */
export default function Envelopes() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(ENVELOPES_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : envelopesView(slice.data)), [slice.data]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Envelopes"
        meta="Every brand owner's support envelope, its position computed now by the envelope engine"
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="Envelope engine" />
          </>
        }
      />
      <Loaded slice={state} label="Envelope figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Envelope figures"
            stats={[
              { label: "Envelopes", value: String(v.stats.count) },
              { label: "Total amount", value: formatAed(v.stats.cap, { compact: true }) },
              { label: "Committed", value: formatAed(v.stats.committed, { compact: true }) },
              { label: "Spent", value: formatAed(v.stats.spent, { compact: true }), note: "Settled, paid out" },
              { label: "Available", value: formatAed(v.stats.available, { compact: true }) }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Envelopes">
        <Loaded slice={state} label="Envelopes" skeleton={<Skeleton className="h-48 w-full" />}>
          {(v) => <EnvelopesTable v={v} />}
        </Loaded>
      </Panel>
    </div>
  );
}
