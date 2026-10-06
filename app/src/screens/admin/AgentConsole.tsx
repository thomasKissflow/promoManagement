import { useId, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bot, CircleDot, Play, PlayCircle, Power, RotateCcw, Save, Sigma, Sunrise, TriangleAlert } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { useAgentRuntime } from "@/agents/useAgentRuntime";
import { catchUpAgents, catchUpRanToday, type AgentRunReport } from "@/agents/runtime";
import { AGENTS, type AgentRun } from "@/domain/types";
import { cn } from "@/lib/cn";
import { errorMessage } from "@/lib/errors";
import { formatDateTime, formatPct, relativeTime } from "@/lib/format";
import { useAsOf, useNow } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { useWrite } from "../shared/useWrite";
import {
  CONSOLE_KEYS, consoleView, MONEY_TEXT, OUTCOME_LABEL, parsePolicy, policyText, ROLE_TO, toInput, triggerText, UNDO_LABEL, UNIT_SUFFIX, type AgentCard, type ConsoleSlice, type ConsoleView, type UndoState
} from "./agents.logic";

const ADMIN = ROLE_PERSON.admin;
const OUTCOME_TONE: Record<AgentRun["outcome"], Tone> = { done: "proof", escalated: "attention", skipped: "neutral" };
const SHOWN = 3;

function TagChip({ c }: { c: AgentCard }) {
  // The agent's honest tag (AI-CATALOGUE §0). Neutral either way: teal is only for AI output itself.
  return c.kind === "rules" ? <RulesChip /> : <StatusChip icon={<Bot aria-hidden />}>{c.meta.tag}</StatusChip>;
}

function PowerSwitch({ c }: { c: AgentCard }) {
  const write = useWrite((s, enabled: boolean) => s.agents.updatePolicy(c.policy?.id ?? "", { byPersonId: ADMIN, enabled }));
  const on = c.enabled;
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={c.meta.name}
        disabled={c.policy === null || write.pending}
        onClick={() => void write.run(!on).catch(() => undefined)}
        className={cn("inline-flex h-7 items-center gap-2 rounded-full border ps-1 pe-2.5 text-sm font-medium disabled:opacity-50", on ? "border-proof/40 bg-proof-soft text-proof" : "border-border bg-surface text-muted")}
      >
        <span className={cn("grid size-5 place-items-center rounded-full", on ? "bg-proof text-bg" : "bg-border text-muted")}>
          <Power className="size-3" aria-hidden />
        </span>
        {on ? "On" : "Off"}
      </button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function PolicyForm({ c }: { c: AgentCard }) {
  const base = useId();
  const initial = useMemo(() => Object.fromEntries(c.fields.map((f) => [f.key, toInput(f, c.values[f.key])])), [c.fields, c.values]);
  const [draft, setDraft] = useState(initial);
  // After a save (or an edit elsewhere) the stored values change: the form shows them, and keeps its read-back note.
  const initialKey = JSON.stringify(initial);
  const [shownKey, setShownKey] = useState(initialKey);
  if (shownKey !== initialKey) {
    setShownKey(initialKey);
    setDraft(initial);
  }
  const parsed = parsePolicy(c.key, draft, c.values);
  const write = useWrite((s, values: Record<string, number>) => s.agents.updatePolicy(c.policy?.id ?? "", { byPersonId: ADMIN, values }));
  const dirty = c.fields.some((f) => draft[f.key] !== initial[f.key]);
  return (
    <form
      aria-label={`${c.meta.name} policy`}
      className="space-y-3 rounded-panel border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (parsed.values !== null && parsed.changed) void write.run(parsed.values).catch(() => undefined);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Policy</h4>
        {c.key === "budget_guardian" && <span className="text-xs text-muted">Warn and hold are the envelope thresholds every screen reads: one source.</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {c.fields.map((f) => {
          const id = `${base}-${f.key}`;
          const error = parsed.errors[f.key];
          return (
            <div key={f.key} className="min-w-0 space-y-1">
              <label htmlFor={id} className="block text-sm font-medium">
                {f.label}
              </label>
              <div className="flex items-center gap-1.5">
                {f.unit === "aed" && <span className="text-sm text-muted">AED</span>}
                <input
                  id={id}
                  inputMode="decimal"
                  value={draft[f.key] ?? ""}
                  aria-invalid={error !== undefined}
                  aria-describedby={`${id}-help`}
                  disabled={c.policy === null}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value.replace(/[^\d.,]/g, "") }))}
                  className={cn("h-8 w-full min-w-0 rounded-control border bg-bg px-2 text-sm tabular-nums", error !== undefined ? "border-critical" : "border-border")}
                />
                {f.unit !== "aed" && <span className="text-sm text-muted">{UNIT_SUFFIX[f.unit]}</span>}
              </div>
              <p id={`${id}-help`} className={cn("text-xs", error !== undefined ? "text-critical-ink" : "text-muted")}>
                {error ?? f.help}
              </p>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" icon={<Save />} disabled={!dirty || parsed.values === null || !parsed.changed || c.policy === null} loading={write.pending}>
          Save policy
        </Button>
        {dirty && (
          <Button size="sm" variant="ghost" onClick={() => setDraft(initial)}>
            Discard changes
          </Button>
        )}
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </form>
  );
}

function UndoButton({ run, undo }: { run: AgentRun; undo: UndoState }) {
  const write = useWrite((s, _: void) => s.agents.undo(run.id, { byPersonId: ADMIN }));
  if (!undo.offered || run.undo === null) return undo.why === null ? null : <p className="text-xs text-muted">{undo.why}.</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" icon={<RotateCcw />} loading={write.pending} onClick={() => void write.run(undefined).catch(() => undefined)}>
        {UNDO_LABEL[run.undo.kind]}
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function RunItem({ run, undo, agent }: { run: AgentRun; undo: UndoState; agent: AgentCard["key"] }) {
  const now = useNow();
  return (
    <li className="min-w-0 space-y-1.5 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusChip tone={OUTCOME_TONE[run.outcome]}>{OUTCOME_LABEL[run.outcome]}</StatusChip>
        {run.undoneAt !== null && <StatusChip icon={<RotateCcw aria-hidden />}>Undone {relativeTime(run.undoneAt, now)}</StatusChip>}
        {run.escalatedTo !== null && run.outcome !== "done" && <span className="text-xs text-muted">to {ROLE_TO[run.escalatedTo]}</span>}
        <span className="text-xs text-muted tabular-nums">
          {triggerText(run.trigger)} · <time dateTime={run.at}>{formatDateTime(run.at)}</time> · {relativeTime(run.at, now)}
        </span>
        <span className="ms-auto break-all font-mono text-[11px] text-muted">{run.id}</span>
      </div>
      <p className="text-sm">{run.note}</p>
      {run.confidence !== null && <p className="text-xs text-muted tabular-nums">Confidence {run.confidence.toFixed(2)} at the time of the run, computed by code</p>}
      <details className="group text-xs">
        <summary className="cursor-pointer text-primary hover:underline">What it did</summary>
        <ul className="mt-1.5 space-y-1" aria-label="Actions">
          {run.actions.map((a, i) => (
            <li key={`${i}-${a}`} className="flex gap-1.5">
              <CircleDot className="mt-0.5 size-3 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0">{a}</span>
            </li>
          ))}
        </ul>
        {Object.keys(run.policyApplied).length > 0 && <p className="mt-1.5 text-muted">Policy at the time of the run: {policyText(agent, run.policyApplied)}</p>}
        {run.model !== null && (
          <p className="mt-1 text-muted">
            Model on record: {run.model}
            {run.tokens !== null && `, ${run.tokens.toLocaleString("en-US")} tokens`}
          </p>
        )}
      </details>
      <UndoButton run={run} undo={undo} />
    </li>
  );
}

function RecentRuns({ c }: { c: AgentCard }) {
  const [all, setAll] = useState(false);
  const shown = all ? c.runs : c.runs.slice(0, SHOWN);
  return (
    <section aria-label={`${c.meta.name} runs`} className="min-w-0 space-y-2">
      <h4 className="text-sm font-semibold">Recent runs</h4>
      {c.runs.length === 0 ? (
        <p className="rounded-panel border border-dashed border-border px-3 py-4 text-sm text-muted">No runs on record yet. Run now to check the current world.</p>
      ) : (
        <ol className="divide-y divide-border rounded-panel border border-border">
          {shown.map(({ run, undo }) => (
            <RunItem key={run.id} run={run} undo={undo} agent={c.key} />
          ))}
        </ol>
      )}
      {c.runs.length > SHOWN && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="text-sm text-primary hover:underline">
          {all ? "Show the latest only" : `Show all ${c.runs.length} runs`}
        </button>
      )}
    </section>
  );
}

function Rates({ c }: { c: AgentCard }) {
  const s = c.stats;
  const decided = s.done + s.escalated;
  const cells = [
    { label: "Runs on record", value: String(s.total), note: s.skipped > 0 ? `${s.skipped} skipped` : "Stored Agent Runs" },
    { label: "Acted alone", value: s.successRate === null ? "None yet" : formatPct(s.successRate), note: `${s.done} of ${decided} decisions` },
    { label: "Undone by a person", value: s.overrideRate === null ? "None yet" : formatPct(s.overrideRate), note: `${s.undone} of ${s.done} actions` }
  ];
  return (
    <dl aria-label={`${c.meta.name} rates`} className="grid divide-y divide-border rounded-panel border border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
      {cells.map((x) => (
        <div key={x.label} className="flex min-w-0 items-baseline justify-between gap-3 px-3 py-2 sm:block">
          <dt className="text-xs text-muted">{x.label}</dt>
          <dd className="text-md font-semibold tabular-nums sm:mt-0.5">{x.value}</dd>
          <dd className="ms-auto text-xs text-muted tabular-nums sm:ms-0">{x.note}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Puts the agent in or out of the morning catch-up (the first internal open of each day runs it). */
function CatchUpSwitch({ c }: { c: AgentCard }) {
  const write = useWrite((s, catchUp: boolean) => s.agents.updatePolicy(c.policy?.id ?? "", { byPersonId: ADMIN, catchUp }));
  const on = c.policy?.values.catchUp === 1;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${c.meta.name} in the morning catch-up`}
        disabled={c.policy === null || write.pending}
        onClick={() => void write.run(!on).catch(() => undefined)}
        className={cn("inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-xs font-medium disabled:opacity-50", on ? "border-primary/40 bg-primary-soft text-primary" : "border-border bg-surface text-muted")}
      >
        <Sunrise className="size-3" aria-hidden />
        {on ? "In the catch-up" : "Not in the catch-up"}
      </button>
      <SavedNote saved={write.saved} error={write.error} />
    </span>
  );
}

/** Today's morning catch-up: which agents are in it, whether today's ran (and when), and a way to run it now. */
function CatchUpPanel({ w, asOf }: { w: Pick<ConsoleSlice, "agentPolicies" | "agentRuns">; asOf: string }) {
  const runtime = useAgentRuntime();
  const m = useMutation({ mutationFn: () => runtime.catchUp({ force: true }) });
  const marked = catchUpAgents(w);
  const last = catchUpRanToday(w, asOf);
  const todays = last === null ? 0 : w.agentRuns.filter((r) => r.trigger.event === last.trigger.event && r.at.slice(0, 10) === asOf.slice(0, 10)).length;
  return (
    <Panel title="Morning catch-up" actions={<RulesChip label="No server: runs on the first open" />}>
      <div className="space-y-3 text-sm">
        <p className="text-muted">Nothing runs while nobody has the app open. The agents marked below run when the first internal user opens the app each day; later opens that day find the runs on record and do nothing. External users never trigger it.</p>
        <p>
          <span className="font-medium">In the catch-up:</span> {marked.length === 0 ? "none yet. Mark an agent on its card below." : marked.map((a) => AGENTS[a].name).join(", ")}
        </p>
        <p className="tabular-nums">
          <span className="font-medium">Today:</span> {last === null ? "no catch-up run on record yet." : `ran at ${formatDateTime(last.at)}, ${todays} ${todays === 1 ? "run" : "runs"} logged.`}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button icon={<Sunrise />} disabled={marked.length === 0} loading={m.isPending} onClick={() => m.mutate()}>
            Run today&apos;s catch-up now
          </Button>
          {m.data !== undefined && (
            <p role="status" className="min-w-0 flex-1 tabular-nums">
              {m.data.length === 0 ? "No agent is in the catch-up." : `${m.data.reduce((a, r) => a + r.logged.length, 0)} new runs from ${m.data.filter((r) => r.status === "ran").length} agents.`}
            </p>
          )}
          {m.error !== null && (
            <p role="alert" className="text-critical-ink">
              Not run: {errorMessage(m.error)}
            </p>
          )}
        </div>
      </div>
    </Panel>
  );
}

function RunNow({ c }: { c: AgentCard }) {
  const runtime = useAgentRuntime();
  const m = useMutation({ mutationFn: () => runtime.run(c.key) });
  const report: AgentRunReport | undefined = m.data;
  return (
    <footer className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-4 py-3">
      <Button size="sm" icon={<Play />} disabled={!c.enabled} loading={m.isPending} onClick={() => m.mutate()}>
        Run now
      </Button>
      {!c.enabled && <span className="text-sm text-muted">Switched off: it runs nothing until it is on.</span>}
      {c.enabled && report !== undefined && (
        <p role="status" className={cn("min-w-0 flex-1 text-sm", report.status === "failed" ? "text-critical-ink" : "text-ink")}>
          {report.summary}
        </p>
      )}
      {m.error !== null && (
        <p role="alert" className="text-sm text-critical-ink">
          Not run: {errorMessage(m.error)}
        </p>
      )}
    </footer>
  );
}

function AgentCardView({ c }: { c: AgentCard }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cn("flex min-w-0 flex-col rounded-panel border bg-bg", c.enabled ? "border-border" : "border-dashed border-border")}>
      <header className="space-y-2 border-b border-border px-4 py-3">
        <div className="flex items-start gap-3">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-control bg-surface", c.enabled ? "text-ink" : "text-muted")} aria-hidden>
            {c.kind === "rules" ? <Sigma className="size-4" /> : <Bot className="size-4" />}
          </span>
          <h3 id={headingId} className="min-w-0 flex-1 pt-1.5 text-md font-semibold">
            {c.meta.name}
          </h3>
          <PowerSwitch c={c} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <TagChip c={c} />
          <StatusChip tone={c.about.money === "never" ? "neutral" : "primary"} className="h-auto min-h-5 whitespace-normal">
            {MONEY_TEXT[c.about.money]}
          </StatusChip>
          {!c.enabled && (
            <StatusChip tone="attention" icon={<TriangleAlert aria-hidden />}>
              Switched off
            </StatusChip>
          )}
        </div>
      </header>
      <div className="flex-1 space-y-4 p-4">
        <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
          <dt className="text-muted">Trigger</dt>
          <dd className="min-w-0">{c.about.trigger}</dd>
          <dt className="text-muted">Escalates to</dt>
          <dd className="min-w-0">{ROLE_TO[c.meta.escalatesTo].replace(/^the /, "The ")}</dd>
          <dt className="text-muted">AI part</dt>
          <dd className="min-w-0">{c.about.ai === null ? "None: no model is involved" : `${c.about.ai}. Code decides; the model writes its text live when the record is opened.`}</dd>
          <dt className="text-muted">Undo</dt>
          <dd className="min-w-0">{c.about.undo}</dd>
          <dt className="text-muted">Morning catch-up</dt>
          <dd className="min-w-0">
            <CatchUpSwitch c={c} />
          </dd>
        </dl>
        <PolicyForm c={c} />
        <Rates c={c} />
        <RecentRuns c={c} />
      </div>
      <RunNow c={c} />
    </section>
  );
}

function RunAll() {
  const runtime = useAgentRuntime();
  const m = useMutation({ mutationFn: () => runtime.runAll() });
  const off = m.data?.filter((r) => r.status === "off").length ?? 0;
  const failed = m.data?.filter((r) => r.status === "failed") ?? [];
  return (
    <section aria-label="Run all agents" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-panel border border-border bg-surface px-4 py-3">
      <Button variant="primary" icon={<PlayCircle />} loading={m.isPending} onClick={() => m.mutate()}>
        Run all agents
      </Button>
      {m.data === undefined ? (
        <p className="min-w-0 flex-1 text-sm text-muted">In the order a day&apos;s events take them: read, clear for posting, re-check, report, plan, guard the envelopes, chase evidence, shepherd deadlines. A switched-off agent is skipped.</p>
      ) : (
        <p role="status" className="min-w-0 flex-1 text-sm tabular-nums">
          {m.data.reduce((a, r) => a + r.logged.length, 0)} new runs from {m.data.filter((r) => r.status === "ran").length} agents
          {off > 0 ? `; ${off} switched off` : ""}
          {failed.length > 0 ? `; stopped: ${failed.map((r) => r.summary).join(" ")}` : "."}
        </p>
      )}
      {m.error !== null && (
        <p role="alert" className="text-sm text-critical-ink">
          Not run: {errorMessage(m.error)}
        </p>
      )}
    </section>
  );
}

function Legend() {
  return (
    <Panel title="How to read the agents" bodyClassName="grid gap-3 text-sm md:grid-cols-3">
      <p className="flex flex-wrap items-center gap-1.5">
        <RulesChip /> No model is involved: the Straight-Through Settler, the Evidence Chaser and the Deadline Shepherd.
      </p>
      <p className="flex flex-wrap items-center gap-1.5">
        <StatusChip icon={<Bot aria-hidden />}>AI + rules</StatusChip>
        <StatusChip icon={<Bot aria-hidden />}>Rules + AI explanation</StatusChip> Code decides; the model reads a document or explains, live when the record is opened.
      </p>
      <p>
        <span className="font-medium">No agent uses AI to decide anything that moves money.</span> Every action is an Agent Run with its reason, the policy at the time and, where one exists, an undo.
      </p>
    </Panel>
  );
}

function Body({ v, w, asOf }: { v: ConsoleView; w: ConsoleSlice; asOf: string }) {
  const t = v.totals;
  return (
    <>
      <CatchUpPanel w={w} asOf={asOf} />
      <StatStrip
        label="Agent figures"
        stats={[
          { label: "Agents on", value: `${t.on} of ${v.cards.length}`, note: t.on === v.cards.length ? "All running" : `${v.cards.length - t.on} switched off` },
          { label: "Runs, last 24 h", value: String(t.runs24h), note: `${t.escalated24h} escalated` },
          { label: "Acted alone", value: t.successRate === null ? "None yet" : formatPct(t.successRate), note: "Of all decisions" },
          { label: "Undone", value: String(t.undone), note: "Never deleted" },
          { label: "Clear money for posting", value: `${v.cards.filter((c) => c.about.money === "settles").length} agent`, note: "Rules only; none posts" }
        ]}
      />
      <Legend />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        {v.cards.map((c) => (
          <AgentCardView key={c.key} c={c} />
        ))}
      </div>
    </>
  );
}

/** Admin · Agent console (★ side trip): the eight agents' policies, their runs on the demo data, and Run now. */
export default function AgentConsole() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(CONSOLE_KEYS);
  const asOf = useAsOf();
  const view = useMemo(() => (slice.data === undefined ? undefined : consoleView(slice.data, asOf)), [slice.data, asOf]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Agent console"
        meta="Eight agents run their rules on the demo data with your session. Each run is logged with its reason and the policy at the time."
        chips={<StatusChip>{dataSource}</StatusChip>}
      />
      <RunAll />
      <Loaded slice={{ ...slice, data: view }} label="The agents" skeleton={<PageSkeleton />}>
        {(v) => (slice.data === undefined ? null : <Body v={v} w={slice.data} asOf={asOf} />)}
      </Loaded>
    </div>
  );
}
