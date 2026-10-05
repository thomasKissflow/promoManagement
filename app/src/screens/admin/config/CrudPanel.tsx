import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import type { ConfigIssue } from "@/domain/engines";
import type { ConfigRow } from "@/domain/types";
import type { EditableConfigKey } from "@/services/contracts";
import { Button } from "@/ui/Button";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { SavedNote } from "../../shared/SavedNote";
import type { HubSlice } from "../config.logic";
import { blankRow, configFields } from "../configFields";
import { ExportButton, IssueList, RetireDialog, RetiredToggle, RowActions, RowDialog, StatusCell, useConfigWrite, useRowEditor } from "./parts";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface CrudPanelProps<K extends EditableConfigKey> {
  collection: K;
  w: HubSlice;
  asOf: string;
  title: string;
  /** Singular noun for the dialogs, e.g. "tax class". */
  noun: string;
  columns: Column<ConfigRow<K>>[];
  /** Defaults to every row of the collection. */
  rows?: ConfigRow<K>[];
  nameOf: (r: ConfigRow<K>) => string;
  retired: (r: ConfigRow<K>) => boolean;
  /** Extra values for a new row (e.g. the kind a filtered list shows). */
  blankExtra?: Partial<ConfigRow<K>>;
  check?: (row: ConfigRow<K>) => readonly ConfigIssue[];
  issues?: readonly ConfigIssue[];
  csv?: { filename: string; build: () => string };
  empty: { title: string; body: string };
  footnote?: ReactNode;
  toolbar?: ReactNode;
  wide?: boolean;
  description?: string;
  canAdd?: boolean;
  retireLabel?: string;
  restoreLabel?: string;
  /** "Show retired" by default; "Show switched off" for rules with an Active switch. */
  retiredLabel?: string;
}

/** A configuration table with add, edit, retire and bring back: the shape most editors share. */
export function CrudPanel<K extends EditableConfigKey>(p: CrudPanelProps<K>) {
  const write = useConfigWrite();
  const ed = useRowEditor<Record<string, unknown>>();
  const [showRetired, setShowRetired] = useState(false);
  const all = p.rows ?? (p.w[p.collection] as ConfigRow<K>[]);
  const shown = showRetired ? all : all.filter((r) => !p.retired(r));
  const open = (row: Record<string, unknown>, isNew: boolean) => {
    write.reset();
    ed.setEditing({ row, isNew });
  };
  const columns: Column<ConfigRow<K>>[] = [
    ...p.columns,
    ...(showRetired ? [{ key: "status", header: "Status", cell: (r: ConfigRow<K>) => <StatusCell active={!p.retired(r)} label={p.retired(r) && p.retiredLabel !== undefined ? "Off" : undefined} /> }] : []),
    {
      key: "actions", header: <span className="sr-only">Actions</span>, align: "end",
      cell: (r) => (
        <RowActions
          name={p.nameOf(r)}
          retired={p.retired(r)}
          retireLabel={p.retireLabel}
          restoreLabel={p.restoreLabel}
          onEdit={() => open(r as unknown as Record<string, unknown>, false)}
          onRetire={() => {
            write.reset();
            ed.setRetiring({ id: (r as { id: string }).id, name: p.nameOf(r) });
          }}
          onRestore={() => void write.run({ op: "restore", collection: p.collection, id: (r as { id: string }).id }).catch(() => undefined)}
        />
      )
    }
  ];
  return (
    <Panel
      title={p.title}
      actions={
        <>
          {p.csv !== undefined && <ExportButton filename={p.csv.filename} csv={p.csv.build} />}
          {p.canAdd !== false && (
            <Button size="sm" variant="primary" icon={<Plus />} onClick={() => open(blankRow(p.collection, p.w, p.asOf, p.blankExtra) as Record<string, unknown>, true)} aria-label={`Add ${p.noun}`}>
              Add
            </Button>
          )}
        </>
      }
      bodyClassName="p-0"
    >
      {(p.toolbar !== undefined || all.some(p.retired) || write.saved !== null || write.error !== null) && (
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
          {p.toolbar}
          <RetiredToggle count={all.filter(p.retired).length} shown={showRetired} onChange={setShowRetired} label={p.retiredLabel} />
          <SavedNote saved={write.saved} error={ed.editing === null && ed.retiring === null ? write.error : null} />
        </div>
      )}
      {p.issues !== undefined && p.issues.length > 0 && (
        <div className="border-b border-border px-4 py-3">
          <IssueList issues={p.issues} label={`${p.title} checks`} />
        </div>
      )}
      <DataTable columns={columns} rows={shown} rowKey={(r) => (r as { id: string }).id} caption={p.title} empty={<EmptyState className="m-4" title={p.empty.title} body={p.empty.body} />} />
      {p.footnote !== undefined && <p className="border-t border-border px-4 py-2 text-xs text-muted">{p.footnote}</p>}
      <RowDialog
        open={ed.editing !== null}
        onOpenChange={(o) => !o && ed.setEditing(null)}
        title={ed.editing?.isNew === true ? `New ${p.noun}` : `Edit ${ed.editing === null ? p.noun : p.nameOf(ed.editing.row as unknown as ConfigRow<K>)}`}
        description={p.description}
        sections={ed.editing === null ? [] : configFields(p.collection, p.w, ed.editing.row as unknown as Partial<ConfigRow<K>>)}
        row={ed.editing?.row ?? {}}
        check={p.check === undefined ? undefined : (row) => p.check!(row as unknown as ConfigRow<K>)}
        onSave={(row) => write.run({ op: "save", collection: p.collection, row: row as any })}
        pending={write.pending}
        error={write.error}
        wide={p.wide}
      />
      <RetireDialog
        open={ed.retiring !== null}
        onOpenChange={(o) => !o && ed.setRetiring(null)}
        name={ed.retiring?.name ?? ""}
        verb={p.retireLabel}
        onRetire={(note) => write.run({ op: "retire", collection: p.collection, id: ed.retiring?.id ?? "", note })}
        pending={write.pending}
        error={write.error}
      />
    </Panel>
  );
}
