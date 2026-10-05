import { useMemo } from "react";
import { Link } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { formatAed, formatPct } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { toInput, UNIT_SUFFIX } from "./agents.logic";
import { POLICIES_KEYS, policiesView, type AgentDefaultRow, type MechanicTolerance, type PoliciesView } from "./policies.logic";

const EVIDENCE_LABEL: Record<string, string> = { photo: "shelf photo", sell_out: "sell-out", erp_invoice: "ERP invoice", document: "document" };

function Value({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-md font-semibold tabular-nums">{value}</dd>
      {note !== undefined && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  );
}

function ToleranceTable({ rows }: { rows: MechanicTolerance[] }) {
  return (
    <ul aria-label="Claim tolerance by mechanic" className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.mechanicId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm">
          <span className="font-medium">{r.name}</span>
          <span className="flex items-center gap-2 text-xs text-muted">
            <StatusChip>{EVIDENCE_LABEL[r.evidence] ?? r.evidence}</StatusChip>
            {r.qtyUnit}
            <span className="font-semibold tabular-nums text-ink">{r.tolerancePct === 0 ? "No tolerance" : `± ${formatPct(r.tolerancePct)}`}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function AgentDefaultCard({ r }: { r: AgentDefaultRow }) {
  return (
    <div className="space-y-1.5 rounded-control border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{r.name}</p>
        <Link to={r.editHref} className="text-xs font-medium text-primary hover:underline">
          Edit in the Agent console
        </Link>
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {r.fields.map((f) => (
          <div key={f.field.key} className="flex items-baseline gap-1.5">
            <dt className="text-xs text-muted">{f.field.label}</dt>
            <dd className="font-semibold tabular-nums">
              {f.field.unit === "aed" ? formatAed(f.value) : f.field.unit === "share" ? `${toInput(f.field, f.value)}${UNIT_SUFFIX[f.field.unit]}` : `${toInput(f.field, f.value)} ${UNIT_SUFFIX[f.field.unit]}`}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Body({ v }: { v: PoliciesView }) {
  const policy = v.policy;
  return (
    <div className="space-y-6">
      <Panel title="Evidence gate" actions={<StatusChip>BR6</StatusChip>}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Value label="Coverage to pass straight through" value={policy === null ? "—" : formatPct(policy.evidenceCoverageThreshold)} note="Below it, the unproven stores' share is held" />
        </dl>
        <p className="mt-2 text-sm text-muted">Applies to claim packs, the Principal Reporter, and every claim line's evidence check: a store counts only with a usable photo, verified inside the geofence.</p>
      </Panel>

      <Panel title="Claim tolerance, by mechanic" actions={<StatusChip>BR13</StatusChip>}>
        <ToleranceTable rows={v.mechanicTolerances} />
        <p className="mt-2 text-sm text-muted">Applies where a claim line's amount is matched against quantity × rate (claimCalc, matching): inside the tolerance, the amount check passes exactly.</p>
      </Panel>

      <Panel title="Match confidence weights" actions={<StatusChip>BR9</StatusChip>}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Value label="Plan" value={formatPct(v.confidenceWeights.plan)} />
          <Value label="Evidence" value={formatPct(v.confidenceWeights.evidence)} />
          <Value label="ERP" value={formatPct(v.confidenceWeights.erp)} />
          <Value label="Amount" value={formatPct(v.confidenceWeights.amount)} />
        </dl>
        <p className="mt-2 text-sm text-muted">Applies to every claim line's match confidence (matching.ts): the four checks weighted and summed. The ERP check itself warns, rather than fails, once sell-in covers at least {formatPct(v.erpWarnShare)} of the claimed cases.</p>
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="Dispute SLA" actions={<StatusChip>BR10</StatusChip>}>
          <Value label="Days to reply" value={policy === null ? "—" : `${policy.disputeSlaDays} days`} />
          <p className="mt-2 text-sm text-muted">Applies to every dispute raised with a retailer: attention as the due date nears, critical once it has passed (sla.ts).</p>
        </Panel>
        <Panel title="Readiness window" actions={<StatusChip>BR12</StatusChip>}>
          <Value label="Days to confirm stock" value={`${v.readinessWindowDays} days`} />
          <p className="mt-2 text-sm text-muted">Applies once a retail partner accepts trade terms: it has this many days to confirm store quantities before the Deadline Shepherd locks the window.</p>
        </Panel>
        <Panel title="Envelope thresholds" actions={<StatusChip>BR2</StatusChip>}>
          <dl className="grid grid-cols-2 gap-4">
            <Value label="Warns from" value={policy === null ? "—" : formatPct(policy.envelopeWarnPct)} />
            <Value label="Holds new drafts above" value={policy === null ? "—" : formatPct(policy.envelopeHoldPct)} />
          </dl>
          <p className="mt-2 text-sm text-muted">Applies to every support envelope's committed share: the Budget Guardian and every envelope indicator on screen read the same two numbers.</p>
        </Panel>
        <Panel title="Geofence radius" actions={<StatusChip>BR6</StatusChip>}>
          <Value label="Metres from the store" value={policy === null ? "—" : `${policy.geofenceRadiusM} m`} />
          <p className="mt-2 text-sm text-muted">Applies to a shelf photo taken on the phone: outside this radius, the photo cannot verify the check.</p>
        </Panel>
      </div>

      <Panel title="Agent policy defaults" actions={<StatusChip>Editable</StatusChip>}>
        <p className="text-sm text-muted">What a policy uses when the Agent console holds no value for it yet. The console edits the live values; these are the code's own fallbacks.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {v.agentDefaults.map((r) => (
            <AgentDefaultCard key={r.agent} r={r} />
          ))}
        </div>
      </Panel>
    </div>
  );
}

/** Admin · Policies (record, read-only): the values the code enforces, imported from the same constants the engines use. */
export default function Policies() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(POLICIES_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : policiesView(slice.data, pagePath("admin", "agents"))), [slice.data]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Policies" meta="The business rules the code enforces, each with the value it reads and where it applies. Read-only; the Agent console edits the agent limits, and Configuration › Policy timers the workflow timers and switches." chips={<StatusChip>{dataSource}</StatusChip>} />
      <Loaded slice={{ ...slice, data: view }} label="Policies" skeleton={<PageSkeleton />}>
        {(v) => <Body v={v} />}
      </Loaded>
    </div>
  );
}
