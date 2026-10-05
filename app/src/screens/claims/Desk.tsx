import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CircleCheck } from "lucide-react";
import { pagePath, recordPath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow, useRealAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { ButtonLink } from "@/ui/ButtonLink";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { confidenceTone } from "@/ui/signature/geometry";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { DISPUTE_STATUS_LABEL } from "../shared/labels";
import { DESK_KEYS, deskView, type DeskException, type DeskView } from "./desk.logic";

function FinanceQueue({ v }: { v: DeskView }) {
  if (v.financeQueue.length === 0) return <EmptyState title="Nothing at finance review" body="An activity arrives here when a deduction links to it or its proof is submitted." />;
  return (
    <ul className="divide-y divide-border">
      {v.financeQueue.map((f) => (
        <li key={f.id}>
          <Link to={recordPath("claims", "finance-review", f.id)} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 hover:bg-surface">
            <span className="min-w-0">
              <span className="block truncate font-medium">{f.name}</span>
              <span className="block truncate text-xs text-muted">
                <span className="font-mono">{f.id}</span> · {f.partnerName}
              </span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(f.claimed)}</span>
              <span className="flex flex-wrap justify-end gap-1">
                {f.steps.map((x) => (
                  <StatusChip key={x} tone="primary">
                    {x}
                  </StatusChip>
                ))}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const claimTo = (claimId: string) => recordHref("claims", "claim", claimId) ?? pagePath("claims", "inbox");

function Queue({ v }: { v: DeskView }) {
  const navigate = useNavigate();
  if (v.exceptions.length === 0) {
    return (
      <div className="p-4">
        <EmptyState icon={<CircleCheck />} title="No exceptions" body={`The Settler cleared ${v.overnight.clearedLines} lines for posting overnight. Every matched line is decided or disputed.`} />
      </div>
    );
  }
  return (
    <DataTable<DeskException>
      caption="Exception queue, ranked by value at risk"
      rows={v.exceptions}
      rowKey={(x) => x.claimLineId}
      onRowClick={(x) => navigate(claimTo(x.claimId))}
      rowLabel={(x) => `Open ${x.claimLineId}, ${formatAed(x.valueAtRisk)} at risk`}
      columns={[
        { key: "line", header: "Line", width: "10rem", cell: (x) => <span className="font-mono text-xs">{x.claimLineId}</span> },
        {
          key: "why",
          header: "Why it is here",
          cell: (x) => (
            <span className="block py-1.5">
              <span className="block font-medium">{x.description}</span>
              <span className="block text-sm text-muted">{x.reasons[0]}</span>
              {x.escalation !== null && (
                <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <AgentChip name={AGENTS[x.escalation.agent].name} kind={AGENTS[x.escalation.agent].tag === "Rules" ? "rules" : "ai+rules"} />
                  {x.escalation.note}
                  {x.escalation.confidence !== null && ` · agent confidence ${formatPct(x.escalation.confidence)} at the time of the run`}
                </span>
              )}
            </span>
          )
        },
        { key: "partner", header: "Retailer", hideOnMobile: true, cell: (x) => x.partnerName },
        { key: "confidence", header: "Match confidence", align: "end", hideOnMobile: true, cell: (x) => <StatusChip tone={confidenceTone(x.confidence)}>{formatPct(x.confidence)}</StatusChip> },
        { key: "risk", header: "Value at risk", align: "end", cell: (x) => <span className="whitespace-nowrap font-medium">{formatAed(x.valueAtRisk)}</span> }
      ]}
    />
  );
}

function AgentWork({ v }: { v: DeskView }) {
  const now = useNow();
  const runs = v.overnight.runs.filter((r) => r.agent === "straight_through_settler" || r.agent === "exception_worker" || r.agent === "claim_intake");
  return (
    <div className="space-y-3">
      <p className="font-medium">{v.overnight.sentence}</p>
      <ol aria-label="Claims agent runs since 18:00 yesterday" className="divide-y divide-border rounded-panel border border-border">
        {runs.slice(0, 6).map((r) => {
          const touched = r.recordsTouched.find((t) => t.kind === "claim" || t.kind === "claimLine");
          const claimId = touched === undefined ? null : touched.kind === "claim" ? touched.id : touched.id.replace(/-L\d+$/, "");
          return (
            <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <AgentChip name={AGENTS[r.agent].name} kind={AGENTS[r.agent].tag === "Rules" ? "rules" : "ai+rules"} />
                <span className="shrink-0 text-xs text-muted tabular-nums">{relativeTime(r.at, now)}</span>
              </div>
              <p>
                {r.note}
                {claimId !== null && (
                  <>
                    {" · "}
                    <Link to={claimTo(claimId)} className="whitespace-nowrap font-mono text-xs text-primary hover:underline">
                      {claimId}
                    </Link>
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ol>
      {runs.length > 6 && <p className="text-xs text-muted">{runs.length - 6} more claims runs since 18:00 yesterday.</p>}
    </div>
  );
}

function DisputesBySla({ v }: { v: DeskView }) {
  if (v.disputesBySla.length === 0) return <EmptyState title="No open disputes" body="Disputes you raise from a claim appear here with their reply clock." />;
  return (
    <ul className="divide-y divide-border">
      {v.disputesBySla.map(({ dispute: d, party, clock }) => (
        <li key={d.id}>
          <Link to={recordHref("claims", "dispute", d.id) ?? pagePath("claims", "disputes")} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 hover:bg-surface">
            <span className="min-w-0">
              <span className="block truncate font-medium">
                <span className="font-mono text-xs">{d.id}</span> · {party}
              </span>
              <span className="block truncate text-sm text-muted">{DISPUTE_STATUS_LABEL[d.status]}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(d.amount)}</span>
              <StatusChip tone={clock.tone}>{clock.label}</StatusChip>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Desk() {
  const slice = useWorldSlice(DESK_KEYS);
  const asOf = useAsOf();
  const realAsOf = useRealAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : deskView(slice.data, asOf, realAsOf)), [slice.data, asOf, realAsOf]);
  const state = { ...slice, data: view };
  const top = view?.exceptions[0];
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="What's the highest-value exception?"
        meta={view === undefined ? "Ranking the exception queue" : view.exceptions.length === 0 ? "Nothing is waiting on a decision" : `${view.exceptions.length} lines awaiting a decision · ${formatAed(view.valueAtRisk)} at risk`}
        actions={top !== undefined ? <ButtonLink to={claimTo(top.claimId)} variant="primary" icon={<ArrowRight />}>Open exception</ButtonLink> : undefined}
      />
      <Loaded slice={state} label="Desk figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {(v) => (
          <StatStrip
            label="Desk figures"
            stats={[
              { label: "Deductions to work", value: formatAed(v.openDeductions.amount), note: `${v.openDeductions.count} at intake or matching`, to: pagePath("claims", "inbox") },
              { label: "At finance review", value: String(v.financeQueue.length), note: v.financeQueue.length === 1 ? "activity" : "activities", to: pagePath("claims", "finance-review") },
              { label: "Average validation cycle", value: v.cycleDays === null ? "None decided" : `${v.cycleDays.toFixed(1)} days`, note: "Receipt to last line decision", to: pagePath("claims", "inbox") },
              { label: "Cleared for posting", value: v.clearedBySettler === null ? "Nothing decided" : formatPct(v.clearedBySettler), note: "Of accepted value, by the Settler", to: pagePath("claims", "inbox") },
              { label: "Open disputed value", value: formatAed(v.openDisputedValue), note: `${v.openDisputes} open · ${v.slaAtRisk} SLAs at risk, ${v.slaPast} past due`, to: pagePath("claims", "disputes") }
            ]}
          />
        )}
      </Loaded>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <Panel title="Exception queue, ranked by value at risk" className="xl:col-span-8" bodyClassName="p-0">
          <Loaded slice={state} label="Exception queue" skeleton={<Skeleton className="m-4 h-40" />}>
            {(v) => <Queue v={v} />}
          </Loaded>
        </Panel>
        <Panel title="At finance review" className="xl:col-span-8 xl:row-start-2" bodyClassName="p-0">
          <Loaded slice={state} label="At finance review" skeleton={<Skeleton className="m-4 h-24" />}>
            {(v) => <FinanceQueue v={v} />}
          </Loaded>
        </Panel>
        <Panel title="Open disputes by reply due" className="xl:col-span-8 xl:row-start-3" bodyClassName="p-0">
          <Loaded slice={state} label="Open disputes" skeleton={<Skeleton className="m-4 h-32" />}>
            {(v) => <DisputesBySla v={v} />}
          </Loaded>
        </Panel>
        <Panel title="Agent work since 18:00 yesterday" className="xl:col-span-4 xl:row-span-3 xl:row-start-1">
          <Loaded slice={state} label="Agent work" skeleton={<Skeleton className="h-40 w-full" />}>
            {(v) => <AgentWork v={v} />}
          </Loaded>
        </Panel>
      </div>
    </div>
  );
}
