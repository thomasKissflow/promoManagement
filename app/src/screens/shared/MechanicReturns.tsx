import { formatPct } from "@/lib/format";
import { BarList } from "@/ui/charts/BarList";
import { DivergingBars } from "@/ui/charts/DivergingBars";
import { EmptyState } from "@/ui/EmptyState";
import { returnsHeadline, type MechanicReturnRow } from "./returns.logic";

const signedPct = (x: number) => `${x < 0 ? "−" : x > 0 ? "+" : ""}${formatPct(Math.abs(x), 1)}`;

/** Incremental cases per AED 1,000 as the headline comparison, then the margin return on a diverging axis. */
export function MechanicReturns({ rows }: { rows: MechanicReturnRow[] }) {
  if (rows.length === 0) return <EmptyState title="No reviewed promotions yet" body="Returns by mechanic appear once a promotion has ended and its sell-out can be baselined." />;
  const headline = returnsHeadline(rows);
  return (
    <div className="space-y-4">
      {headline !== null && <p className="text-base font-medium">{headline}</p>}
      <BarList label="Incremental cases per AED 1,000 of spend" emphasisKey={rows[0].mechanicId} data={rows.map((m) => ({ key: m.mechanicId, label: m.name, value: m.casesPerThousand, display: `${m.casesPerThousand.toFixed(1)} cases` }))} />
      <h3 className="pt-1 text-sm font-semibold">Margin return on spend</h3>
      <DivergingBars
        label="Return on trade spend by mechanic"
        axis={(x) => formatPct(x)}
        positiveLabel="Margin return above its cost"
        negativeLabel="Margin return below its cost"
        data={rows.map((m) => ({ key: m.mechanicId, label: m.name, value: m.roi, display: signedPct(m.roi) }))}
      />
      <p className="text-xs text-muted">Return = (incremental margin − spend) ÷ spend, from each promotion's baselined uplift. It is margin-based, so a mechanic can lift volume and still return less than it cost.</p>
    </div>
  );
}
