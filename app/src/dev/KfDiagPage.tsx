// /dev/kf: the presenter's view of the Kissflow connection (the CAFM KfDiag pattern). The Custom UI runs in a
// cross-origin iframe whose console never reaches the Kissflow tab, so what the connection did is shown here: the
// transport and SDK status, counts per flow against the seeding plan, the hydration time, integrity and mapping
// warnings, and the last calls. Reads only; part 2 adds the [TEST] write with read-back.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatDateTime } from "@/lib/format";
import type { KissflowServices } from "@/services/kissflow";
import type { FlowLoad, HydrateProgress } from "@/services/kissflow/hydrate";
import { RECONSTRUCTED } from "@/services/kissflow/inverse";
import planCounts from "@/services/kissflow/plan-counts.json";
import { probeBodyEncoding, type SdkTransport } from "@/services/kissflow/transport-sdk";
import { useServices } from "@/services/provider";
import { DataSourceSwitch } from "@/shell/DataSourceSwitch";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { StatusChip } from "@/ui/StatusChip";
import { flowRows, loadSummary } from "./kfDiag.logic";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2 rounded-panel border border-border p-4 text-sm">
      <h2 className="text-md font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

export default function KfDiagPage() {
  const services = useServices();
  const kf = services.kind === "kissflow" ? (services as KissflowServices) : null;
  const [reloading, setReloading] = useState<HydrateProgress | null>(null);
  const [, bump] = useState(0);
  const [probe, setProbe] = useState<Record<string, string> | null>(null);
  const [probing, setProbing] = useState(false);
  const conn = kf?.connection() ?? null;
  const status = conn?.transport.status() ?? null;
  const loads: FlowLoad[] = reloading?.flows ?? conn?.hydrated.flows ?? [];
  const rows = flowRows(planCounts.flows, loads);
  const summary = conn === null ? null : loadSummary(conn.hydrated);

  const reload = async () => {
    if (kf === null) return;
    setReloading({ flows: [] });
    try {
      await kf.reload((p) => setReloading(p));
    } finally {
      setReloading(null);
      bump((n) => n + 1);
    }
  };
  const runProbe = async () => {
    if (conn === null || conn.transport.kind !== "sdk") return;
    setProbing(true);
    try {
      const t = conn.transport as SdkTransport;
      const r = await probeBodyEncoding(t);
      setProbe(r);
      if (r.string.startsWith("honoured")) t.bodyEncoding = "string";
      else if (r.object.startsWith("honoured")) t.bodyEncoding = "object";
    } finally {
      setProbing(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Kissflow connection</h1>
        <StatusChip tone={kf !== null ? "proof" : "neutral"}>{kf !== null ? "Kissflow services" : "Demo services"}</StatusChip>
        <span className="ms-auto" />
        <Link to="/" className="text-sm text-primary underline">
          Back to the app
        </Link>
      </header>

      <Section title="Data source">
        <p className="text-muted">Live Kissflow data is single-use: nothing there is ever deleted, so a demo walked on it cannot be walked again the same way. Rehearsal runs the same app on the local demo seed, which Reset restores.</p>
        <DataSourceSwitch className="max-w-sm" />
      </Section>

      {kf === null && (
        <Section title="Not connected">
          <p>
            This page runs on demo data. Inside Kissflow the app connects through the SDK on its own; in development open <code className="font-mono">?data=kf</code> to read the live app through the dev proxy. <code className="font-mono">?data=demo</code> always forces demo data.
          </p>
        </Section>
      )}

      {status !== null && (
        <Section title="Transport">
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">Transport</dt>
            <dd>{status.label}</dd>
            <dt className="text-muted">App</dt>
            <dd className="font-mono">{status.appId ?? "unknown"}</dd>
            <dt className="text-muted">Account</dt>
            <dd className="font-mono">{status.accountId ?? "unknown"}</dd>
            <dt className="text-muted">User</dt>
            <dd>{status.user === null ? "the API user (dev proxy)" : `${status.user.name} · ${status.user.email} · roles: ${status.user.appRoles.map((r) => r.name).join(", ") || "none"}`}</dd>
            {Object.entries(status.facts).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {status.kind === "sdk" && (
            <div className="space-y-1 pt-2">
              <Button size="sm" loading={probing} onClick={() => void runProbe()}>
                Check how kf.api sends bodies (read-only)
              </Button>
              {probe !== null && (
                <p>
                  JSON string: {probe.string} · object: {probe.object}
                </p>
              )}
            </div>
          )}
        </Section>
      )}

      {summary !== null && (
        <Section title="Last load">
          <p className="tabular-nums">
            {summary.flows} flows read in {summary.seconds} s at {formatDateTime(conn?.hydrated.loadedAt ?? "")} · {summary.rows.toLocaleString("en")} records · {summary.failed} failed · world shifted by {summary.offsetDays} {Math.abs(summary.offsetDays) === 1 ? "day" : "days"}
          </p>
          <p>
            Integrity errors: <strong className="tabular-nums">{conn?.hydrated.integrity.length}</strong> · mapping warnings: <strong className="tabular-nums">{conn?.hydrated.warnings.length}</strong>
          </p>
          <Button size="sm" loading={reloading !== null} onClick={() => void reload()}>
            Reload from Kissflow
          </Button>
        </Section>
      )}

      <DataTable
        caption="Records per flow: read from Kissflow and planned by the seeding plan"
        columns={[
          { key: "flow", header: "Flow", cell: (r) => r.flow },
          { key: "read", header: "Read", align: "end", cell: (r) => <span className="tabular-nums">{r.read ?? "–"}</span> },
          { key: "plan", header: "Plan", align: "end", cell: (r) => <span className="tabular-nums">{r.plan}</span> },
          { key: "state", header: "State", cell: (r) => (r.tone === null ? r.state : <StatusChip tone={r.tone}>{r.state}</StatusChip>) }
        ]}
        rows={rows}
        rowKey={(r) => r.flowId}
      />

      {conn !== null && conn.hydrated.integrity.length > 0 && (
        <Section title="Integrity errors (first 30)">
          <ul className="list-disc space-y-0.5 ps-5">{conn.hydrated.integrity.slice(0, 30).map((e) => <li key={e}>{e}</li>)}</ul>
        </Section>
      )}
      {conn !== null && conn.hydrated.warnings.length > 0 && (
        <Section title="Mapping warnings (first 30)">
          <ul className="list-disc space-y-0.5 ps-5">{conn.hydrated.warnings.slice(0, 30).map((e) => <li key={e}>{e}</li>)}</ul>
        </Section>
      )}
      <Section title="Not stored in Kissflow: how the reader fills it">
        <ul className="list-disc space-y-0.5 ps-5">{RECONSTRUCTED.map((e) => <li key={e}>{e}</li>)}</ul>
      </Section>
      {kf !== null && (
        <Section title="Last writes (saved to Kissflow first, then read back)">
          {kf.writeLog().length === 0 ? (
            <p className="text-muted">No write in this session yet.</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {kf.writeLog().slice().reverse().map((w, i) => (
                <li key={i} className={w.ok ? "" : "text-critical-ink"}>
                  <span className="font-mono">{w.ok ? "ok " : "ERR"} {w.at.slice(11, 19)}</span> · {w.collections.join(", ")}
                  {w.report !== undefined ? ` · ${w.report.calls} calls` : ""}
                  {w.error !== undefined ? ` · ${w.error}` : ""}
                  {w.report?.steps.map((st) => <div key={st} className="ps-4 font-mono">{st}</div>)}
                  {(w.report?.waiting.length ?? 0) > 0 && <div className="ps-4 text-muted">Waits for its step: {w.report?.waiting.join(", ")}</div>}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      {conn !== null && (
        <Section title="Last calls">
          <ul className="space-y-0.5 font-mono text-xs">
            {[...conn.transport.trace].slice(-30).reverse().map((c, i) => (
              <li key={i} className={c.ok ? "" : "text-critical-ink"}>
                {c.ok ? "ok " : "ERR"} {c.ms} ms · {c.call}
                {c.rows !== undefined ? ` · ${c.rows} rows` : ""}
                {c.error !== undefined ? ` · ${c.error}` : ""}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </main>
  );
}
