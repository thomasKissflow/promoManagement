import { useState } from "react";
import { Save, Undo2 } from "lucide-react";
import { stageMapIssues } from "@/domain/engines";
import { CONFIG_LABELS, type StageMapRow, type StageProcess } from "@/domain/types";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/Button";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { SavedNote } from "../../shared/SavedNote";
import { stageMapCsv, type HubSlice } from "../config.logic";
import { configFields } from "../configFields";
import { ExportButton, IssueList, RowActions, RowDialog, useConfigWrite, useRowEditor } from "./parts";

const L = CONFIG_LABELS;
const PROCESSES = Object.keys(L.stageProcess) as StageProcess[];

/** The stage map (design v2 §3.4): codes, not step names. Relabel inline (saved together), or open a row for its ERP statuses. */
export function StageMapTab({ w }: { w: HubSlice }) {
  const [process, setProcess] = useState<StageProcess>("activity");
  const [labels, setLabels] = useState<Record<string, string>>({});
  const write = useConfigWrite();
  const ed = useRowEditor<StageMapRow>();
  const rows = w.stageMap.filter((s) => s.process === process && s.status === "active").sort((a, b) => a.sortOrder - b.sortOrder || a.stageCode.localeCompare(b.stageCode));
  const changed = w.stageMap.filter((s) => labels[s.id] !== undefined && labels[s.id].trim() !== s.label);
  const blank = changed.some((s) => labels[s.id].trim() === "");
  const issues = stageMapIssues(w.stageMap);
  const columns: Column<StageMapRow>[] = [
    { key: "code", header: "Stage code", cell: (s) => <span className="whitespace-nowrap font-mono text-xs">{s.stageCode}</span> },
    {
      key: "label", header: "Business label",
      cell: (s) => {
        const v = labels[s.id] ?? s.label;
        const dirty = v.trim() !== s.label;
        return (
          <input
            aria-label={`Label for ${s.stageCode}`}
            value={v}
            onChange={(e) => setLabels((m) => ({ ...m, [s.id]: e.target.value }))}
            className={cn("my-1 h-8 w-full min-w-48 rounded-control border bg-bg px-2 text-sm", v.trim() === "" ? "border-critical" : dirty ? "border-attention" : "border-border")}
          />
        );
      }
    },
    { key: "native", header: "Native step (frozen)", hideOnMobile: true, cell: (s) => <span className="text-sm text-muted">{s.nativeStepName ?? "Not a Kissflow step"}</span> },
    {
      key: "level", header: "Level", hideOnMobile: true,
      cell: (s) =>
        s.approvalLevel === null ? <span className="text-muted">—</span> : (
          <span className="whitespace-nowrap text-sm">
            L{s.approvalLevel}
            {s.position !== null && ` · ${L.position[s.position]}`}
            {s.overdueTwinOf !== null && <span className="text-muted"> (overdue)</span>}
          </span>
        )
    },
    { key: "spine", header: "Lifecycle", hideOnMobile: true, cell: (s) => <span className="whitespace-nowrap text-sm">{L.spineStage[s.spineStage]}</span> },
    { key: "erp", header: "ERP status", hideOnMobile: true, cell: (s) => <span className="font-mono text-xs">{s.erpStatus ?? "—"}</span> },
    { key: "actions", header: <span className="sr-only">Actions</span>, align: "end", cell: (s) => <RowActions name={s.stageCode} retired={false} onEdit={() => (write.reset(), ed.setEditing({ row: s, isNew: false }))} /> }
  ];
  return (
    <Panel title="Stage map" actions={<ExportButton filename="stage-map.csv" csv={() => stageMapCsv(w.stageMap)} />} bodyClassName="p-0">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
        <div role="group" aria-label="Process" className="flex flex-wrap gap-1">
          {PROCESSES.map((p) => (
            <Button key={p} size="sm" variant={process === p ? "primary" : "secondary"} aria-pressed={process === p} onClick={() => setProcess(p)}>
              {L.stageProcess[p]} <span className="tabular-nums opacity-80">({w.stageMap.filter((s) => s.process === p && s.status === "active").length})</span>
            </Button>
          ))}
        </div>
      </div>
      {issues.length > 0 && (
        <div className="border-b border-border px-4 py-3">
          <IssueList issues={issues} label="Stage map checks" />
        </div>
      )}
      <div role="group" aria-label="Relabels" className="flex flex-wrap items-center gap-2 border-b border-border bg-bg px-4 py-2">
        {changed.length === 0 ? (
          <p className="text-sm text-muted">Type over a label to relabel a stage. Labels show in this app only; the native Kissflow step names stay neutral.</p>
        ) : (
          <>
            <StatusChip tone="attention">{changed.length} unsaved {changed.length === 1 ? "relabel" : "relabels"}</StatusChip>
            <Button
              size="sm"
              variant="primary"
              icon={<Save />}
              disabled={blank}
              loading={write.pending}
              onClick={() =>
                void write
                  .run({ op: "saveMany", collection: "stageMap", rows: changed.map((s) => ({ ...s, label: labels[s.id].trim() })), note: "Relabelled in the configuration hub" })
                  .then(() => setLabels({}))
                  .catch(() => undefined)
              }
            >
              Save relabels
            </Button>
            <Button size="sm" variant="ghost" icon={<Undo2 />} onClick={() => setLabels({})}>
              Discard
            </Button>
            {blank && <span className="text-sm text-critical-ink">A label cannot be blank.</span>}
          </>
        )}
        <SavedNote saved={write.saved} error={ed.editing === null ? write.error : null} />
      </div>
      <DataTable columns={columns} rows={rows} rowKey={(s) => s.id} caption={`${L.stageProcess[process]} stages`} empty={<EmptyState className="m-4" title="No stages for this process" body="Stage rows arrive with the configuration seed." />} />
      <p className="border-t border-border px-4 py-2 text-xs text-muted">
        Statuses report by stage code, never by step name. The simulator and the approval queues show these labels. ERP statuses are placeholders until the customer maps its own.
      </p>
      <RowDialog
        open={ed.editing !== null}
        onOpenChange={(o) => !o && ed.setEditing(null)}
        title={`Edit ${ed.editing?.row.stageCode ?? ""}`}
        description="The code and the native step are fixed; everything else can change."
        sections={ed.editing === null ? [] : configFields("stageMap", w, ed.editing.row)}
        row={(ed.editing?.row ?? {}) as unknown as Record<string, unknown>}
        check={(row) => stageMapIssues([...w.stageMap.filter((s) => s.id !== row.id), row as unknown as StageMapRow]).filter((i) => i.rowId === row.id)}
        onSave={(row) => write.run({ op: "save", collection: "stageMap", row: row as never })}
        pending={write.pending}
        error={write.error}
        wide
      />
    </Panel>
  );
}
