import { useMemo, useState } from "react";
import { Store } from "lucide-react";
import { formatAed } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { accountRows, ACCOUNTS_KEYS, type AccountRow } from "./accounts.logic";

const columns: Column<AccountRow>[] = [
  {
    key: "name",
    header: "Retail account",
    cell: (r) => (
      <span className="block min-w-0">
        <span className="block truncate font-medium">{r.name}</span>
        <span className="block truncate text-xs text-muted">
          {r.group} · {r.formatLabel}
        </span>
      </span>
    )
  },
  { key: "tier", header: "Tier", hideOnMobile: true, cell: (r) => <StatusChip tone={r.tier === "strategic" ? "primary" : "neutral"}>{r.tierLabel}</StatusChip> },
  { key: "stores", header: "Stores", align: "end", cell: (r) => <span className="tabular-nums">{r.stores.length}</span> },
  { key: "inMarket", header: "In market", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{r.inMarket}</span> },
  { key: "active", header: "Active promotions", align: "end", cell: (r) => <span className="tabular-nums">{r.activePromotions}</span> },
  { key: "committed", header: "Committed spend", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.committedSpend, { compact: true })}</span> },
  {
    key: "claims",
    header: "Open claims / disputes",
    align: "end",
    hideOnMobile: true,
    cell: (r) => (
      <span className="whitespace-nowrap tabular-nums">
        {r.openClaims} / {r.openDisputes}
      </span>
    )
  }
];

/** Trade Marketing's account directory (extra): every retail account, its stores and where the trade spend stands. */
export default function Accounts() {
  const slice = useWorldSlice(ACCOUNTS_KEYS);
  const rows = useMemo(() => (slice.data === undefined ? undefined : accountRows(slice.data)), [slice.data]);
  const [selected, setSelected] = useState<string | null>(null);
  const state = { ...slice, data: rows };
  const selectedRow = rows?.find((r) => r.id === selected) ?? null;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Retail accounts" meta={rows === undefined ? "Loading" : `${rows.length} accounts · ${rows.reduce((a, r) => a + r.stores.length, 0)} stores`} />
      <Loaded slice={state} label="Your figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Your figures"
            stats={[
              { label: "Retail accounts", value: String(v.length) },
              { label: "Stores", value: String(v.reduce((a, r) => a + r.stores.length, 0)) },
              { label: "In market now", value: String(v.reduce((a, r) => a + r.inMarket, 0)) },
              { label: "Committed spend", value: formatAed(v.reduce((a, r) => a + r.committedSpend, 0), { compact: true }) },
              { label: "Open claims / disputes", value: `${v.reduce((a, r) => a + r.openClaims, 0)} / ${v.reduce((a, r) => a + r.openDisputes, 0)}` }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <Panel title="Accounts" className="xl:col-span-8" bodyClassName="p-0">
          <Loaded slice={state} label="Retail accounts" skeleton={<div className="p-4"><Skeleton className="h-64 w-full" /></div>}>
            {(v) => (
              <DataTable
                caption="Retail accounts"
                rows={v}
                rowKey={(r) => r.id}
                onRowClick={(r) => setSelected(r.id === selected ? null : r.id)}
                rowLabel={(r) => `Show the stores at ${r.name}`}
                selectedKey={selected ?? undefined}
                columns={columns}
                empty={<EmptyState title="No retail accounts on record" />}
              />
            )}
          </Loaded>
        </Panel>
        <Panel title={selectedRow === null ? "Stores" : `Stores at ${selectedRow.name}`} className="xl:col-span-4">
          {selectedRow === null ? (
            <EmptyState icon={<Store />} title="Select an account" body="Choose a row to see its stores." />
          ) : selectedRow.stores.length === 0 ? (
            <EmptyState title="No stores on record" />
          ) : (
            <ul className="divide-y divide-border" aria-label={`Stores at ${selectedRow.name}`}>
              {selectedRow.stores.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{s.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                    {s.city}
                    <StatusChip>Tier {s.tier}</StatusChip>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
