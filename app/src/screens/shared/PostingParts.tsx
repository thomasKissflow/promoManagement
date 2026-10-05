// The posting split on screen (rebase T3.4): the documents of a round, each with its net, tax and amount, the credit
// note's lines at their own rates, the zero documents said out loud, and the simulated ERP numbers labelled so.
import { formatAed } from "@/lib/format";
import { StatusChip } from "@/ui/StatusChip";
import type { DocumentView } from "./postingDocs.logic";
import { SIMULATED_ERP } from "./postingDocs.logic";

const money = (x: number) => formatAed(x, { fils: true });

export function DocumentsList({ docs, omitted, label = "Posting documents" }: { docs: readonly DocumentView[]; omitted: string | null; label?: string }) {
  return (
    <div className="space-y-2">
      <ul aria-label={label} className="divide-y divide-border rounded-panel border border-border">
        {docs.map((d) => (
          <li key={d.kind} aria-label={`${d.label} ${money(d.amount)}`} className="space-y-1 px-3 py-2.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="min-w-0">
                <span className="font-medium">{d.label}</span>
                <span className="text-muted"> · {d.counterparty}</span>
              </span>
              <span className="whitespace-nowrap text-base font-semibold tabular-nums">{money(d.amount)}</span>
            </div>
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums">
              <span>Net {money(d.net)}</span>
              <span>{d.tax > 0 ? `Tax ${money(d.tax)}` : "Untaxed"}</span>
              {d.docType !== null && <span>Document {d.docType}</span>}
              {d.account !== null && <span className="break-all">Account {d.account}</span>}
              {d.taxCode !== null && <span>Tax code {d.taxCode}</span>}
            </p>
            {d.erpDocNo !== null && (
              <p className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono">{d.erpDocNo}</span>
                <StatusChip>{SIMULATED_ERP}</StatusChip>
              </p>
            )}
            {d.lines.length > 0 && (
              <details className="text-xs">
                <summary className="cursor-pointer text-muted">Tax per line ({d.lines.length})</summary>
                <ul className="mt-1 space-y-0.5 tabular-nums">
                  {d.lines.map((l) => (
                    <li key={l.lineId} className="flex flex-wrap justify-between gap-x-3">
                      <span className="font-mono">{l.lineId}</span>
                      <span>
                        {money(l.net)} + {l.ratePct}% {money(l.tax)}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
      {omitted !== null && <p className="text-xs text-muted">{omitted}</p>}
    </div>
  );
}
