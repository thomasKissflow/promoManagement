// Commercial Finance's ERP monitor (rebase T3.4, design v2 §2.4 ACT.ERP, §6 ErpAdapter; D67): every posting set by park
// status (parked, posted, reversed before posting) with its simulated ERP numbers and idempotency key, the activities
// posted and waiting on the ERP references, and when those come back (policy erp.postingDelay: the next catch-up, when
// the Settler's watch completes it, or here). Everything ERP is simulated and labelled so.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bot, Plug } from "lucide-react";
import { useAgentRuntime } from "@/agents/useAgentRuntime";
import { ROLE_PERSON } from "@/app/identity";
import { recordPath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { agentFailure, agentOutcome, OUTCOME_CLASS, type AgentOutcome } from "../shared/agentOutcome.logic";
import { Loaded } from "../shared/Loaded";
import { PARK_TONE, SIMULATED_ERP } from "../shared/postingDocs.logic";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import { RebateErpPanel } from "../agreements/RebatePosting";
import { countText, erpMonitorView, POSTING_KEYS, type AwaitingErp, type ErpMonitorView, type ErpRow } from "./posting.logic";

const ME = ROLE_PERSON.finance;

function AwaitingRow({ a, onDone }: { a: AwaitingErp; onDone: (text: string) => void }) {
  const complete = useWrite((s, _: void) => s.tradeActivities.completeErp(a.activityId, { by: { kind: "human", personId: ME } }));
  const runtime = useAgentRuntime();
  const [note, setNote] = useState<string | null>(null);
  // A Settler run that completed nothing (switched off, stopped, or nothing came back) says so and keeps the buttons.
  const [watch, setWatch] = useState<AgentOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <li className="space-y-2 px-4 py-3 text-sm" aria-label={`Awaiting ERP references: ${a.activityName}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Link to={recordPath("finance", "posting", a.activityId)} className="font-medium text-primary hover:underline">
          {a.activityName}
        </Link>
        <span className="font-mono text-xs text-muted">{a.setId ?? "No set"}</span>
      </div>
      <p className="text-xs text-muted">
        Posted{a.postedAt !== null ? ` ${formatDateTime(a.postedAt)}` : ""}
        {a.postedBy !== null ? ` by ${a.postedBy}` : ""} · <span className="font-mono">{a.erpNumbers ?? ""}</span> · {SIMULATED_ERP}
      </p>
      {note !== null ? (
        <p className="text-proof">{note}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" loading={complete.pending} onClick={() => void complete
                .run(undefined)
                .then(() => {
                  const t = `${a.activityName}: ERP references returned (${SIMULATED_ERP}): ERP posting completed.`;
                  setNote(t);
                  onDone(t);
                })
                .catch(() => undefined)}>
            Complete ERP posting
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Bot aria-hidden />}
            loading={busy}
            onClick={() => {
              setBusy(true);
              setWatch(null);
              void runtime
                .settlerOn(a.activityId)
                .then((r) => {
                  const o = agentOutcome(r);
                  if (!o.done) return setWatch(o);
                  setNote(o.text);
                  onDone(`${a.activityName}: ${o.text}`);
                })
                .catch((e: unknown) => setWatch(agentFailure(e)))
                .finally(() => setBusy(false));
            }}
          >
            Run the Settler's watch now
          </Button>
          <SavedNote saved={null} error={complete.error} />
          {watch !== null && <p className={`basis-full text-sm ${OUTCOME_CLASS[watch.tone]}`}>{watch.text}</p>}
        </div>
      )}
    </li>
  );
}

function SetsTable({ v }: { v: ErpMonitorView }) {
  if (v.rows.length === 0) return <EmptyState title="No posting set yet" body="Rounds appear here once finance review sends them to posting." />;
  return (
    <DataTable<ErpRow>
      caption="Posting sets by status"
      rows={v.rows}
      rowKey={(r) => r.setId}
      columns={[
        {
          key: "set",
          header: "Set",
          cell: (r) => (
            <span className="block min-w-0 py-1">
              <span className="block font-mono text-xs">{r.setId}</span>
              <span className="block truncate text-sm">
                {r.activityName} · {r.round}
              </span>
              {r.note !== null && <span className="block text-xs text-muted">{r.note}</span>}
            </span>
          )
        },
        {
          key: "erp",
          header: `${SIMULATED_ERP} numbers`,
          hideOnMobile: true,
          cell: (r) => (
            <span className="block py-1 font-mono text-xs">
              {r.erpNumbers === null ? <span className="text-muted">Not parked</span> : r.erpNumbers.split(" · ").map((n) => <span key={n} className="block">{n}</span>)}
              <span className="mt-1 block break-all text-muted">{r.idempotencyKey}</span>
            </span>
          )
        },
        { key: "gross", header: "Customer side", align: "end", cell: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{formatAed(r.gross, { fils: true })}</span> },
        { key: "status", header: "Status", align: "end", cell: (r) => <StatusChip tone={PARK_TONE[r.status]}>{r.statusLabel}</StatusChip> }
      ]}
    />
  );
}

/** ERP monitor: what waits on the simulated ERP references, and every posting set by status. */
export default function ErpMonitor() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(POSTING_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : erpMonitorView(slice.data)), [slice.data]);
  const [done, setDone] = useState<string | null>(null);
  return (
    <Loaded slice={{ ...slice, data: view }} label="ERP monitor" skeleton={<PageSkeleton />}>
      {(v) => (
        <div className="space-y-6 p-4 sm:p-6">
          <ScreenHeader
            title="ERP monitor: parked, posted, reversed"
            meta={v.delay}
            chips={
              <>
                <StatusChip>{dataSource}</StatusChip>
                <StatusChip>{SIMULATED_ERP}</StatusChip>
              </>
            }
          />
          <StatStrip
            label="ERP monitor"
            stats={[
              { label: "Awaiting ERP references", value: v.awaiting.length, note: "posted, not yet returned" },
              { label: "Parked", value: v.counts.parked.sets, note: countText(v.counts.parked) },
              { label: "Posted", value: v.counts.posted.sets, note: countText(v.counts.posted) },
              { label: "Reversed before posting", value: v.counts.reversed.sets, note: countText(v.counts.reversed) },
              { label: "ERP", value: "Simulated", note: "no real ERP call is made" }
            ]}
          />
          {done !== null && (
            <section aria-label="ERP update" className="rounded-panel border border-proof/25 bg-proof-soft p-3 text-sm">
              <p className="font-medium">{done}</p>
            </section>
          )}
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <Panel title="Awaiting ERP references" className="xl:col-span-4" bodyClassName="p-0">
              <p className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted">
                <AgentChip name={AGENTS.straight_through_settler.name} kind="rules" /> its watch completes ERP posting when the references return
              </p>
              {v.awaiting.length === 0 ? (
                <div className="p-4">
                  <EmptyState icon={<Plug />} title="Nothing waits on the ERP" body="An approved posting waits here until its simulated references return." />
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {v.awaiting.map((a) => (
                    <AwaitingRow key={a.activityId} a={a} onDone={setDone} />
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Posting sets" className="xl:col-span-8" bodyClassName="p-0">
              <SetsTable v={v} />
            </Panel>
          </div>
          <RebateErpPanel />
        </div>
      )}
    </Loaded>
  );
}
