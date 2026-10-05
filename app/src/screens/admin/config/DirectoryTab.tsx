import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { catchAllReport, coverageReport, directoryIssues, directoryRowIssues, positionLabel, settingValue, sodReport, type ConfigIssue } from "@/domain/engines";
import { CONFIG_LABELS, POSITIONS, type DirectoryRow, type PositionKey } from "@/domain/types";
import { Button } from "@/ui/Button";
import { DataTable, type Column } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { SavedNote } from "../../shared/SavedNote";
import { StatStrip } from "../../shared/StatStrip";
import { directoryCsv, type HubSlice } from "../config.logic";
import { blankRow, configFields } from "../configFields";
import { ExportButton, RetireDialog, RetiredToggle, RowActions, RowDialog, StatusCell, useConfigWrite, useRowEditor } from "./parts";
import { Simulator } from "./Simulator";

const L = CONFIG_LABELS;
const CHECK_LABEL: Record<string, string> = { shadowed: "Shadowed", joint: "Joint", person_inactive: "Person inactive", duplicate: "Duplicate", person_missing: "No person", position_unknown: "Unknown position", dates: "Dates" };

function scopeText(r: DirectoryRow, w: HubSlice): { main: string; extra: string[] } {
  const name = <T extends { id: string; name: string }>(xs: readonly T[], id: string | null) => (id === null ? null : xs.find((x) => x.id === id)?.name ?? id);
  const parts = [name(w.salesUnits, r.salesUnitId), name(w.principals, r.principalId), r.customerGroup === null ? null : L.customerGroup[r.customerGroup]].filter((x): x is string => x !== null);
  const extra = [
    name(w.legalEntities, r.legalEntityId), r.outletClass === null ? null : L.outletClass[r.outletClass], r.customerChain, name(w.retailPartners, r.customerAccountId), r.processScope === "all" ? null : `${L.directoryScope[r.processScope]} only`
  ].filter((x): x is string => x !== null);
  return { main: parts.length === 0 && extra.length === 0 ? "All (catch-all)" : parts.length === 0 ? "All" : parts.join(" · "), extra };
}

function DirectoryPanel({ w, asOf, issues }: { w: HubSlice; asOf: string; issues: ConfigIssue[] }) {
  const [position, setPosition] = useState<PositionKey | "">("");
  const [showRetired, setShowRetired] = useState(false);
  const write = useConfigWrite();
  const ed = useRowEditor<Partial<DirectoryRow>>();
  const byRow = useMemo(() => {
    const m = new Map<string, ConfigIssue[]>();
    for (const i of issues) if (i.rowId !== null) m.set(i.rowId, [...(m.get(i.rowId) ?? []), i]);
    return m;
  }, [issues]);
  const all = w.approverDirectory.filter((r) => position === "" || r.position === position);
  const rows = (showRetired ? all : all.filter((r) => r.status === "active")).sort((a, b) => a.key.localeCompare(b.key));
  const open = (row: Partial<DirectoryRow>, isNew: boolean) => {
    write.reset();
    ed.setEditing({ row, isNew });
  };
  const person = (id: string) => w.people.find((p) => p.id === id);
  const columns: Column<DirectoryRow>[] = [
    { key: "key", header: "Key", cell: (r) => <span className="font-mono text-xs">{r.key}</span> },
    {
      key: "position", header: "Position",
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-1">
          {L.position[r.position]}
          {r.roleType === "escalation" && <StatusChip>Escalation</StatusChip>}
        </span>
      )
    },
    {
      key: "person", header: "Person",
      cell: (r) => {
        const p = person(r.personId);
        const status = p?.status ?? "active";
        return (
          <span className="flex flex-wrap items-center gap-1">
            <span className="font-medium">{p?.name ?? r.personId}</span>
            {status !== "active" && <StatusChip tone="attention">{L.personStatus[status]}</StatusChip>}
          </span>
        );
      }
    },
    {
      key: "scope", header: "Scope",
      cell: (r) => {
        const s = scopeText(r, w);
        return (
          <span className="block min-w-40 py-1.5">
            <span className="block">{s.main}</span>
            {s.extra.length > 0 && <span className="block text-xs text-muted">{s.extra.join(" · ")}</span>}
          </span>
        );
      }
    },
    { key: "priority", header: "Priority", align: "end", hideOnMobile: true, cell: (r) => r.priority },
    {
      key: "checks", header: "Checks", hideOnMobile: true,
      cell: (r) =>
        r.status === "retired" ? <StatusCell active={false} /> : (
          <span className="flex flex-wrap gap-1">
            {(byRow.get(r.id) ?? []).map((i) => (
              <StatusChip key={i.code} tone={i.level === "error" ? "critical" : i.level === "warning" ? "attention" : "neutral"}>
                <span title={i.message}>{CHECK_LABEL[i.code] ?? i.code}</span>
              </StatusChip>
            ))}
          </span>
        )
    },
    {
      key: "actions", header: <span className="sr-only">Actions</span>, align: "end",
      cell: (r) => (
        <RowActions
          name={r.key}
          retired={r.status === "retired"}
          onEdit={() => open(r, false)}
          onRetire={() => {
            write.reset();
            ed.setRetiring({ id: r.id, name: r.key });
          }}
          onRestore={() => void write.run({ op: "restore", collection: "approverDirectory", id: r.id }).catch(() => undefined)}
        />
      )
    }
  ];
  const rowIssues = (row: Record<string, unknown>) => {
    const r = { ...(row as unknown as DirectoryRow), id: (row.id as string | undefined) ?? "(new)", key: (row.key as string) === "" ? "This row" : (row.key as string) };
    return directoryRowIssues(r, w.approverDirectory, w.people);
  };
  return (
    <Panel
      title="Approver directory"
      actions={
        <>
          <ExportButton filename="approver-directory.csv" csv={() => directoryCsv(w)} />
          <Button size="sm" variant="primary" icon={<Plus />} onClick={() => open(blankRow("approverDirectory", w, asOf, position === "" ? {} : { position }), true)}>
            Add row
          </Button>
        </>
      }
      bodyClassName="p-0"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
        <label className="flex items-center gap-2 text-sm">
          Position
          <select value={position} onChange={(e) => setPosition(e.target.value as PositionKey | "")} className="h-9 rounded-control border border-border bg-bg px-2 text-sm">
            <option value="">Every position</option>
            {POSITIONS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <RetiredToggle count={all.filter((r) => r.status === "retired").length} shown={showRetired} onChange={setShowRetired} />
        <SavedNote saved={write.saved} error={ed.editing === null && ed.retiring === null ? write.error : null} />
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        caption="Approver directory"
        empty={<EmptyState className="m-4" title="No directory rows" body="Add a row for each person who fills a position, scoped by sales unit, principal and customer group." />}
      />
      <p className="border-t border-border px-4 py-2 text-xs text-muted">
        A blank scope means All. The most specific matching row wins, then the lowest priority; rows still tied are joint approvers. Inactive or departed people stay listed and are skipped.
      </p>
      <RowDialog
        open={ed.editing !== null}
        onOpenChange={(o) => !o && ed.setEditing(null)}
        title={ed.editing?.isNew === true ? "New directory row" : `Edit ${ed.editing?.row.key ?? ""}`}
        description="Who fills a position for a scope. One person per row."
        sections={ed.editing === null ? [] : configFields("approverDirectory", w, ed.editing.row)}
        row={(ed.editing?.row ?? {}) as Record<string, unknown>}
        check={rowIssues}
        onSave={(row) => write.run({ op: "save", collection: "approverDirectory", row: row as never })}
        pending={write.pending}
        error={write.error}
        wide
      />
      <RetireDialog
        open={ed.retiring !== null}
        onOpenChange={(o) => !o && ed.setRetiring(null)}
        name={ed.retiring?.name ?? ""}
        onRetire={(note) => write.run({ op: "retire", collection: "approverDirectory", id: ed.retiring?.id ?? "", note })}
        pending={write.pending}
        error={write.error}
      />
    </Panel>
  );
}

function Reports({ w, asOf }: { w: HubSlice; asOf: string }) {
  const [process, setProcess] = useState<"activity" | "agreement">("activity");
  const coverage = useMemo(() => coverageReport(w, asOf, process), [w, asOf, process]);
  const moved = coverage.gaps.filter((g) => g.movedFromLevel !== null);
  const name = <T extends { id: string; name: string }>(xs: readonly T[], id: string) => xs.find((x) => x.id === id)?.name ?? id;
  const gapsByLevel = coverage.gaps.reduce<Map<string, typeof coverage.gaps>>((m, g) => {
    const k = `${g.salesUnitId}|${g.level}|${g.reason ?? ""}`;
    m.set(k, [...(m.get(k) ?? []), g]);
    return m;
  }, new Map());
  return (
    <Panel
      title="Coverage report"
      actions={
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only sm:not-sr-only">Process</span>
          <select aria-label="Coverage for" value={process} onChange={(e) => setProcess(e.target.value as "activity" | "agreement")} className="h-8 rounded-control border border-border bg-bg px-2 text-sm">
            <option value="activity">Activity</option>
            <option value="agreement">Agreement</option>
          </select>
        </label>
      }
    >
      <p className="text-sm">
        <span className="font-semibold tabular-nums">{coverage.gaps.length === 0 ? "No gaps" : `${coverage.gaps.length} gaps`}</span>
        <span className="text-muted">
          {" "}
          across {coverage.combos} sales unit × principal × customer group combinations and {coverage.rows.length} level checks under the {L.preset[coverage.preset]} preset
          {coverage.rows.some((r) => r.viaFallback) ? `; ${coverage.rows.filter((r) => r.viaFallback).length} found through the fallback position` : ""}.
        </span>
      </p>
      {coverage.gaps.length > 0 && (
        <ul aria-label="Coverage gaps" className="mt-3 space-y-2">
          {[...gapsByLevel.values()].map((gs) => (
            <li key={`${gs[0].salesUnitId}-${gs[0].level}-${gs[0].reason}`} className="rounded-control border border-attention/40 bg-attention-soft px-3 py-2 text-sm">
              <p className="font-medium text-attention-ink">{gs[0].reason}</p>
              <p className="text-xs text-muted">
                Level {gs[0].level} · {[...new Set(gs.map((g) => name(w.principals, g.principalId)))].join(", ")} · {[...new Set(gs.map((g) => L.customerGroup[g.customerGroup]))].join(", ")}
              </p>
            </li>
          ))}
        </ul>
      )}
      {moved.length > 0 && (
        <p className="mt-3 rounded-control border border-border bg-surface px-3 py-2 text-sm">
          <span className="font-medium">{moved.length === 1 ? "1 gap was moved, not closed" : `${moved.length} gaps were moved, not closed`}:</span>{" "}
          <span className="text-muted">
            the fallback {positionLabel(settingValue(w.policySettings, "routing.fallbackPosition"))} stood in at level {[...new Set(moved.map((g) => g.movedFromLevel))].join(", ")}, so segregation of duties then removes them at their own level. Add a directory row for the
            earlier level to close it.
          </span>
        </p>
      )}
      <p className="mt-3 text-xs text-muted">The batch mode of the simulator: every combination in the master data, every level the active rules can require, with segregation of duties down the chain.</p>
    </Panel>
  );
}

function SodAndCatchAll({ w }: { w: HubSlice }) {
  const sod = useMemo(() => sodReportOf(w), [w]);
  const catchAll = useMemo(() => catchAllReport(w.approverDirectory, w.people), [w]);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Panel title="Segregation of duties" actions={<StatusChip tone={sod.length === 0 ? "proof" : "attention"}>{sod.length === 0 ? "Clear" : `${sod.length} to review`}</StatusChip>}>
        {sod.length === 0 ? (
          <p className="text-sm text-muted">Nobody holds two positions in overlapping scopes.</p>
        ) : (
          <ul aria-label="Segregation of duties findings" className="space-y-2 text-sm">
            {sod.map((f) => (
              <li key={f.personId}>{f.message}</li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">Routing still skips the initiator and anyone already approving the item at another level ({settingValue(w.policySettings, "routing.sod") === "off" ? "off under this preset" : "next candidate"}).</p>
      </Panel>
      <Panel title="Catch-all rows" actions={<StatusChip tone={catchAll.some((c) => c.tie) ? "attention" : "neutral"}>{catchAll.filter((c) => c.tie).length} ties</StatusChip>}>
        {catchAll.length === 0 ? (
          <p className="text-sm text-muted">No wildcard-only rows: every row names at least one scope.</p>
        ) : (
          <ul aria-label="Catch-all rows" className="space-y-1.5 text-sm">
            {catchAll.map((c) => (
              <li key={`${c.position}-${c.roleType}`} className="flex flex-wrap items-start gap-2">
                {c.tie && <StatusChip tone="attention">Tie</StatusChip>}
                <span className="min-w-0 flex-1">{c.message}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

const sodReportOf = (w: HubSlice) => sodReport(w.approverDirectory, w.people);

export function DirectoryTab({ w, asOf }: { w: HubSlice; asOf: string }) {
  const issues = useMemo(() => directoryIssues(w.approverDirectory, w.people), [w.approverDirectory, w.people]);
  const coverage = useMemo(() => coverageReport(w, asOf), [w, asOf]);
  const sod = useMemo(() => sodReportOf(w), [w]);
  const catchAll = useMemo(() => catchAllReport(w.approverDirectory, w.people), [w]);
  const active = w.approverDirectory.filter((r) => r.status === "active");
  return (
    <div className="space-y-6">
      <StatStrip
        label="Directory checks"
        stats={[
          { label: "Active rows", value: String(active.length), note: `${new Set(active.map((r) => r.personId)).size} people` },
          { label: "Coverage gaps", value: String(coverage.gaps.length), note: `${coverage.rows.length} level checks` },
          { label: "Segregation of duties", value: String(sod.length), note: sod.length === 0 ? "Clear" : "People to review" },
          { label: "Catch-all rows", value: String(catchAll.reduce((n, c) => n + c.rowIds.length, 0)), note: `${catchAll.filter((c) => c.tie).length} ties` },
          { label: "Row checks", value: String(issues.filter((i) => i.level !== "info").length), note: `${issues.filter((i) => i.level === "info").length} joint notes` }
        ]}
      />
      <Simulator w={w} asOf={asOf} />
      <DirectoryPanel w={w} asOf={asOf} issues={issues} />
      <Reports w={w} asOf={asOf} />
      <SodAndCatchAll w={w} />
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <RulesChip /> The simulator and the reports run the routing engine that submit will use once Phase 2 switches promotions to these rules (today's promotions route on the Authority matrix); no model is involved.
      </p>
    </div>
  );
}
