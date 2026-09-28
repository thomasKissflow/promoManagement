import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bot } from "lucide-react";
import { pagePath } from "@/app/roles";
import { AGENTS } from "@/domain/types";
import { formatAed, formatPct, relativeTime } from "@/lib/format";
import { useNow, useRealAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { overnightWork } from "../shared/agentActivity.logic";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { AGENT_ACTIVITY_KEYS, agentActivityView, type AgentActivityView, type AgentCardSummary, type RecentRun } from "./agents.logic";

const OUTCOME_TONE: Record<RecentRun["run"]["outcome"], Tone> = { done: "proof", escalated: "attention", skipped: "neutral" };
const SHOWN = 8;

function AgentCard({ c }: { c: AgentCardSummary }) {
  const now = useNow();
  return (
    <section aria-label={c.name} className="min-w-0 space-y-2 rounded-panel border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold">
          <Bot aria-hidden className="size-4 text-muted" />
          {c.name}
        </h4>
        <StatusChip>{c.tag}</StatusChip>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
        <div>
          <dt className="text-xs text-muted">Runs</dt>
          <dd className="font-medium tabular-nums">{c.runs}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Last run</dt>
          <dd className="tabular-nums">{c.lastRunAt === null ? "Never" : relativeTime(c.lastRunAt, now)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Actions taken</dt>
          <dd className="font-medium tabular-nums">{c.actionsTaken}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Value involved</dt>
          <dd className="font-medium tabular-nums">{formatAed(c.valueInvolved, { compact: true })}</dd>
        </div>
      </dl>
      {(c.escalated > 0 || c.undone > 0) && (
        <p className="text-xs text-muted">
          {c.escalated > 0 && `${c.escalated} escalated`}
          {c.escalated > 0 && c.undone > 0 && " · "}
          {c.undone > 0 && `${c.undone} undone`}
        </p>
      )}
    </section>
  );
}

function RunRow({ x }: { x: RecentRun }) {
  const now = useNow();
  const r = x.run;
  const href = x.claimId !== null ? recordHref("executive", "claim", x.claimId) : x.promotionId !== null ? recordHref("executive", "promotion", x.promotionId) : null;
  return (
    <li className="space-y-1 px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <AgentChip name={AGENTS[r.agent].name} kind={AGENTS[r.agent].tag === "Rules" ? "rules" : "ai+rules"} />
        <StatusChip tone={OUTCOME_TONE[r.outcome]}>{r.outcome}</StatusChip>
        <span className="ms-auto shrink-0 text-xs text-muted tabular-nums">{relativeTime(r.at, now)}</span>
      </div>
      <p>
        {href !== null ? (
          <Link to={href} className="text-primary hover:underline">
            {r.note}
          </Link>
        ) : (
          r.note
        )}
        {r.confidence !== null && <span className="text-muted"> · confidence {formatPct(r.confidence)} at the time of the run</span>}
        {x.value > 0 && <span className="text-muted"> · {formatAed(x.value, { compact: true })} involved</span>}
      </p>
    </li>
  );
}

/** Executive · Agents (operations, depth): a read-only overview of agent activity. Run and edit controls live on Admin's Agent console. */
export default function Agents() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(AGENT_ACTIVITY_KEYS);
  const realAsOf = useRealAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : { activity: agentActivityView(slice.data), overnight: overnightWork(slice.data, realAsOf) }), [slice.data, realAsOf]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="What have the agents done?"
        meta="Every agent run on record, with its reason and the policy at the time. Run now and policy edits live on Admin's Agent console."
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="From stored runs" />
          </>
        }
        actions={
          <Link to={pagePath("admin", "agents")} className="text-sm text-primary hover:underline">
            Open Agent console
          </Link>
        }
      />
      <Loaded slice={state} label="Agent figures" skeleton={<Skeleton className="h-16 w-full" />}>
        {({ activity: v, overnight }) => (
          <StatStrip
            label="Agent figures"
            stats={[
              { label: "Agents active", value: `${v.cards.filter((c) => c.runs > 0).length} of ${v.cards.length}`, note: "Have run at least once" },
              { label: "Runs on record", value: String(v.totals.runs), note: `${v.totals.escalated} escalated` },
              { label: "Undone by a person", value: String(v.totals.undone), note: "Never deleted" },
              { label: "Value involved", value: formatAed(v.totals.valueInvolved, { compact: true }), note: "Summed once per run, not per record" },
              { label: "Since 18:00 yesterday", value: String(overnight.runs.length), note: overnight.sentence }
            ]}
          />
        )}
      </Loaded>
      <Panel title="Per agent" actions={<RulesChip label="Stored runs" />}>
        <Loaded slice={state} label="Per agent" skeleton={<Skeleton className="h-40 w-full" />}>
          {({ activity: v }) => (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {v.cards.map((c) => (
                <AgentCard key={c.key} c={c} />
              ))}
            </div>
          )}
        </Loaded>
      </Panel>
      <Panel title="Recent runs" bodyClassName="p-0">
        <Loaded slice={state} label="Recent runs" skeleton={<Skeleton className="m-4 h-48" />}>
          {({ activity: v }) => <RecentRuns v={v} />}
        </Loaded>
      </Panel>
    </div>
  );
}

function RecentRuns({ v }: { v: AgentActivityView }) {
  const [all, setAll] = useState(false);
  if (v.recent.length === 0) return <div className="p-4"><EmptyState title="No agent runs yet" body="Runs appear here once an agent acts on the demo data." /></div>;
  const shown = all ? v.recent : v.recent.slice(0, SHOWN);
  return (
    <div>
      <ol className="divide-y divide-border" aria-label="Agent runs, newest first">
        {shown.map((x) => (
          <RunRow key={x.run.id} x={x} />
        ))}
      </ol>
      {v.recent.length > SHOWN && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="w-full border-t border-border px-3 py-2 text-start text-sm text-primary hover:underline">
          {all ? "Show the latest only" : `Show all ${v.recent.length} runs`}
        </button>
      )}
    </div>
  );
}
