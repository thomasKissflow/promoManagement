import { useMemo, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { configChanges, type ChangeRow, type HubSlice } from "../config.logic";

const SHOWN = 50;

const COLUMNS: Column<ChangeRow>[] = [
  { key: "at", header: "When", cell: (c) => <time dateTime={c.entry.at} className="whitespace-nowrap text-sm tabular-nums">{formatDateTime(c.entry.at)}</time> },
  { key: "area", header: "Area", cell: (c) => <StatusChip>{c.area}</StatusChip> },
  {
    key: "what", header: "Change",
    cell: (c) => (
      <span className="block py-1.5">
        <span className="block">{c.entry.summary}</span>
        {c.entry.note !== null && <span className="block text-xs text-muted">Why: {c.entry.note}</span>}
      </span>
    )
  },
  { key: "who", header: "By", hideOnMobile: true, cell: (c) => c.who },
  { key: "id", header: "Entry", hideOnMobile: true, cell: (c) => <span className="font-mono text-xs text-muted">{c.entry.id}</span> }
];

/** Every configuration and master write, from the activity log (one entry per write, BR14). */
export function ChangeLogTab({ w }: { w: Pick<HubSlice, "activity" | "people"> }) {
  const rows = useMemo(() => configChanges(w), [w]);
  const [area, setArea] = useState("");
  const areas = [...new Set(rows.map((r) => r.area))].sort();
  const shown = rows.filter((r) => area === "" || r.area === area);
  return (
    <Panel
      title="Change log"
      actions={
        areas.length > 1 ? (
          <label className="flex items-center gap-2 text-sm">
            <span className="sr-only sm:not-sr-only">Area</span>
            <select aria-label="Area" value={area} onChange={(e) => setArea(e.target.value)} className="h-8 rounded-control border border-border bg-bg px-2 text-sm">
              <option value="">Every area</option>
              {areas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        ) : undefined
      }
      bodyClassName="p-0"
    >
      <DataTable
        columns={COLUMNS}
        rows={shown.slice(0, SHOWN)}
        rowKey={(c) => c.entry.id}
        caption="Configuration changes"
        empty={<EmptyState className="m-4" title="No configuration changes yet" body="Every save, retire and bring-back in this hub and in Masters is logged here with who made it and why." />}
      />
      <p className="border-t border-border px-4 py-2 text-xs text-muted tabular-nums">
        {shown.length > SHOWN ? `The latest ${SHOWN} of ${shown.length} changes. ` : ""}Read from the activity log, where every write leaves exactly one entry.
      </p>
    </Panel>
  );
}
