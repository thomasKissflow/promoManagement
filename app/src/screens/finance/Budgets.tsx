import { useMemo } from "react";
import { formatAed } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { BarList } from "@/ui/charts/BarList";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { BUDGETS_KEYS, budgetsView, type BudgetsView, type ByPeriodRow, type ByPrincipalRow } from "./budgets.logic";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";

function PositionTable<T extends { envelopes: number; cap: number; committed: number; spent: number; available: number; utilisationPct: string }>({
  rows,
  caption,
  nameOf
}: {
  rows: T[];
  caption: string;
  nameOf: (r: T) => string;
}) {
  if (rows.length === 0) return <EmptyState title="No approved envelopes" body="Budget position appears here once a brand owner's envelope is approved." />;
  return (
    <div data-scroll-x className="overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-base">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-xs font-medium text-muted">
            <th scope="col" className="h-9 px-3 text-start">{caption === "By brand owner" ? "Brand owner" : "Period"}</th>
            <th scope="col" className="h-9 px-3 text-end">Envelopes</th>
            <th scope="col" className="h-9 px-3 text-end">Amount</th>
            <th scope="col" className="h-9 px-3 text-end">Committed</th>
            <th scope="col" className="h-9 px-3 text-end">Spent</th>
            <th scope="col" className="h-9 px-3 text-end">Available</th>
            <th scope="col" className="h-9 px-3 text-end">Utilisation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="h-9 border-b border-border tabular-nums last:border-0">
              <td className="px-3 font-medium">{nameOf(r)}</td>
              <td className="px-3 text-end">{r.envelopes}</td>
              <td className="px-3 text-end">{formatAed(r.cap, { compact: true })}</td>
              <td className="px-3 text-end">{formatAed(r.committed, { compact: true })}</td>
              <td className="px-3 text-end">{formatAed(r.spent, { compact: true })}</td>
              <td className="px-3 text-end">{formatAed(r.available, { compact: true })}</td>
              <td className="px-3 text-end">
                <StatusChip tone={r.available < 0 ? "critical" : "neutral"}>{r.utilisationPct}</StatusChip>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Body({ v }: { v: BudgetsView }) {
  return (
    <div className="space-y-6">
      <Panel title="By brand owner" actions={<RulesChip label="Envelope engine" />}>
        <div className="space-y-4">
          <PositionTable<ByPrincipalRow> rows={v.byPrincipal} caption="By brand owner" nameOf={(r) => r.name} />
          {v.byPrincipal.length > 0 && (
            <BarList
              label="Committed by brand owner"
              emphasisKey={v.byPrincipal[0].principalId}
              data={v.byPrincipal.map((r) => ({ key: r.principalId, label: r.name, value: r.committed, display: formatAed(r.committed, { compact: true }), note: `of ${formatAed(r.cap, { compact: true })}` }))}
            />
          )}
        </div>
      </Panel>
      <Panel title="By period" actions={<RulesChip label="Envelope engine" />}>
        <PositionTable<ByPeriodRow> rows={v.byPeriod} caption="By period" nameOf={(r) => r.label} />
      </Panel>
    </div>
  );
}

/** Commercial Finance · Budgets (analytics, extra): budget position by brand owner and by period. */
export default function Budgets() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(BUDGETS_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : budgetsView(slice.data)), [slice.data]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Budget position"
        meta="Total envelopes vs committed, spent and available, by brand owner and by period"
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="Envelope engine" />
          </>
        }
      />
      <Loaded slice={state} label="Budget figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Budget figures"
            stats={[
              { label: "Total envelopes", value: formatAed(v.totals.cap, { compact: true }) },
              { label: "Committed", value: formatAed(v.totals.committed, { compact: true }), note: v.totals.utilisationPct },
              { label: "Spent", value: formatAed(v.totals.spent, { compact: true }), note: "Settled, paid out" },
              { label: "Available", value: formatAed(v.totals.available, { compact: true }) }
            ]}
          />
        )}
      </Loaded>
      <Loaded slice={state} label="Budget position" skeleton={<Skeleton className="h-64 w-full" />}>
        {(v) => <Body v={v} />}
      </Loaded>
    </div>
  );
}
