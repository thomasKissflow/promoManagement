import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDateTime, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow, useRealAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { BarList } from "@/ui/charts/BarList";
import { ColumnAxis, ColumnChart } from "@/ui/charts/ColumnChart";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { InstrumentRow } from "@/ui/signature/InstrumentRow";
import { Loaded } from "../shared/Loaded";
import { MechanicReturns } from "../shared/MechanicReturns";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { COCKPIT_KEYS, cockpitView, type CockpitView } from "./cockpit.logic";

/** The Executive opens claims from Money trail (read-only reconcile view). */
const claimLink = (id: string): string => recordHref("executive", "claim", id) ?? pagePath("executive", "money-trail");

function Instruments({ v }: { v: CockpitView }) {
  return (
    <div>
      {v.instruments.map((i) => (
        <InstrumentRow key={i.key} label={i.label} value={i.value} progress={i.progress} target={i.target} tone={i.tone} note={i.note} />
      ))}
    </div>
  );
}

function Overnight({ v }: { v: CockpitView }) {
  const now = useNow();
  const o = v.overnight;
  const shown = o.runs.slice(0, 5);
  return (
    <div className="space-y-3">
      <p className="text-base font-medium">{o.sentence}</p>
      <ol className="divide-y divide-border rounded-panel border border-border" aria-label="Agent runs since 18:00 yesterday">
        {shown.map((r) => (
          <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <AgentChip name={AGENTS[r.agent].name} kind={AGENTS[r.agent].tag === "Rules" ? "rules" : "ai+rules"} />
              <span className="shrink-0 text-xs text-muted tabular-nums">{relativeTime(r.at, now)}</span>
            </div>
            <p className="text-ink">
              {r.note}
              {r.confidence !== null && <span className="text-muted"> · confidence {formatPct(r.confidence)} at the time of the run</span>}
            </p>
          </li>
        ))}
      </ol>
      {o.runs.length > shown.length && <p className="text-xs text-muted">{o.runs.length - shown.length} more runs since 18:00 yesterday. Each is an Agent Run record with its reason and policy; the lines the Settler cleared for posting can be reopened from its run until finance review uses them.</p>}
    </div>
  );
}

function Exceptions({ v }: { v: CockpitView }) {
  if (v.exceptions.length === 0) {
    return <EmptyState icon={<CircleCheck />} title="No exceptions" body={`The Settler cleared ${v.overnight.clearedLines} lines for posting overnight. Nothing is waiting on a decision.`} />;
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">
        {v.exceptionCount} lines awaiting a decision, <span className="font-medium tabular-nums text-ink">{formatAed(v.exceptionValue)}</span> at risk. Confidence is computed now from the plan, the evidence and the ERP.
      </p>
      <ul className="divide-y divide-border rounded-panel border border-border">
        {v.exceptions.map((x) => (
          <li key={x.claimLineId}>
            <Link to={claimLink(x.claimId)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2 hover:bg-surface">
              <span className="min-w-0">
                <span className="block truncate font-medium">{x.description}</span>
                <span className="block truncate text-xs text-muted">
                  <span className="font-mono">{x.claimLineId}</span> · {x.partnerName} · {x.reasons[0]}
                </span>
              </span>
              <span className="text-end">
                <span className="block font-medium tabular-nums">{formatAed(x.valueAtRisk)}</span>
                <span className="block text-xs text-muted tabular-nums">confidence {formatPct(x.confidence)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Envelopes({ v }: { v: CockpitView }) {
  return (
    <div className="space-y-5">
      {v.envelopes.map((p) => (
        <section key={p.principalId} aria-label={p.name} className="space-y-3">
          <h3 className="text-sm font-semibold">{p.name}</h3>
          {p.rows.map((r) => (
            <EnvelopeBar key={r.envelopeId} label={r.name} figures={r.figures} />
          ))}
        </section>
      ))}
    </div>
  );
}

export default function Cockpit() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(COCKPIT_KEYS);
  const asOf = useAsOf();
  const realAsOf = useRealAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : cockpitView(slice.data, asOf, realAsOf)), [slice.data, asOf, realAsOf]);
  const state = { ...slice, data: view };
  const panelSkeleton = <Skeleton className="h-48 w-full" />;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Is trade spend under control and proven?"
        meta={`Computed from the records as of ${formatDateTime(asOf)}, Dubai time`}
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="Figures computed by rules" />
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Pilot metrics">
            <Loaded slice={state} label="Pilot metrics" skeleton={panelSkeleton}>
              {(v) => <Instruments v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Top exceptions by value at risk">
            <Loaded slice={state} label="Top exceptions" skeleton={panelSkeleton}>
              {(v) => <Exceptions v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Trade spend, planned to recovered">
            <Loaded slice={state} label="Trade spend" skeleton={panelSkeleton}>
              {(v) => <BarList label="Trade spend, planned to recovered" data={v.spend.map((s) => ({ key: s.key, label: s.label, value: s.amount, display: formatAed(s.amount, { compact: true }) }))} />}
            </Loaded>
          </Panel>
          <Panel title="Envelope burn by brand owner">
            <Loaded slice={state} label="Envelope burn" skeleton={panelSkeleton}>
              {(v) => <Envelopes v={v} />}
            </Loaded>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <Panel title="Overnight agent work">
            <Loaded slice={state} label="Overnight agent work" skeleton={panelSkeleton}>
              {(v) => <Overnight v={v} />}
            </Loaded>
          </Panel>
          <Panel title="Over-claimed by retailer, last 90 days">
            <Loaded slice={state} label="Over-claims by retailer" skeleton={panelSkeleton}>
              {(v) =>
                v.overClaims.length === 0 ? (
                  <EmptyState title="No over-claims in the last 90 days" body="Disputed, recovered and written-off amounts appear here, with value still at risk." />
                ) : (
                  <div className="space-y-3">
                    <BarList
                      label="Over-claimed by retailer, last 90 days"
                      emphasisKey={v.overClaims[0].partnerId}
                      data={v.overClaims.map((o) => ({ key: o.partnerId, label: o.name, value: o.amount, display: formatAed(o.amount), note: o.topClaimId !== null ? `Largest: ${o.topClaimId}` : undefined, to: o.topClaimId !== null ? claimLink(o.topClaimId) : undefined }))}
                    />
                    <p className="text-xs text-muted">Disputed, recovered and written off, plus value at risk on lines awaiting a decision. Ask the copilot (Ask, in the top bar) a question like this: it answers from the same records.</p>
                  </div>
                )
              }
            </Loaded>
          </Panel>
          <Panel title="Leakage caught per month">
            <Loaded slice={state} label="Leakage caught per month" skeleton={panelSkeleton}>
              {(v) => (
                <div>
                  <ColumnChart label="Value stopped by disputes, by month raised" data={v.leakage.map((m) => ({ key: m.month, label: m.label, value: m.amount, display: formatAed(m.amount, { compact: true }) }))} />
                  <ColumnAxis labels={v.leakage.map((m) => m.label)} />
                  <p className="mt-2 text-xs text-muted">Value stopped by line disputes, by the month each was raised.</p>
                </div>
              )}
            </Loaded>
          </Panel>
          <Panel title="Return by mechanic">
            <Loaded slice={state} label="Return by mechanic" skeleton={panelSkeleton}>
              {(v) => <MechanicReturns rows={v.mechanics} />}
            </Loaded>
          </Panel>
        </div>
      </div>
    </div>
  );
}
