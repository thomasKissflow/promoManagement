import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ExternalLink, Gavel, SendHorizontal } from "lucide-react";
import { formatUsd } from "@/ai/meter";
import { useSession } from "@/app/session";
import { Button } from "@/ui/Button";
import { BarList } from "@/ui/charts/BarList";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { NeedsKeyNotice } from "../shared/NeedsKeyNotice";
import { NEEDS_KEY_REASON } from "@/ai/runtime";
import type { CopilotAction, SourceRef, ToolResult } from "./tools";
import { useCopilot, type CopilotEntry, type SessionUsage } from "./useCopilot";

const BASIS = "tool results computed by code from the records";
const tokens = (n: number) => n.toLocaleString("en-US");

function Chart({ r }: { r: ToolResult }) {
  if (r.chart === null || r.chart.data.length === 0) return null;
  return (
    <figure className="space-y-2 rounded-panel border border-border p-3">
      <figcaption className="flex items-center gap-2 text-xs text-muted">
        <RulesChip />
        <span>{r.chart.label}</span>
      </figcaption>
      <BarList label={r.chart.label} data={r.chart.data} emphasisKey={r.chart.emphasisKey} />
    </figure>
  );
}

function Sources({ list, onNavigate }: { list: SourceRef[]; onNavigate: () => void }) {
  if (list.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted">Sources</p>
      <ul aria-label="Sources" className="flex flex-wrap gap-1.5">
        {list.map((s) => (
          <li key={`${s.kind}-${s.id}`}>
            {s.href !== null ? (
              <Link to={s.href} onClick={onNavigate} className="inline-flex h-6 items-center rounded-[4px] border border-border bg-surface px-1.5 text-xs font-medium text-primary hover:underline">
                {s.label}
              </Link>
            ) : (
              <span className="inline-flex h-6 items-center rounded-[4px] border border-border bg-surface px-1.5 text-xs text-ink">{s.label}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A safe action behind a confirm step: open a record, or pre-fill Draft dispute for a person to review and send. */
function Action({ a, onDone }: { a: CopilotAction; onDone: () => void }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button size="sm" icon={a.kind === "draft_dispute" ? <Gavel /> : <ExternalLink />} onClick={() => setAsking(true)}>
        {a.label}
      </Button>
    );
  return (
    <div role="group" aria-label={`Confirm: ${a.label}`} className="w-full space-y-2 rounded-panel border border-border bg-surface p-2 text-sm">
      <p>{a.confirm}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            setAsking(false);
            navigate(a.href);
            onDone();
          }}
        >
          {a.kind === "draft_dispute" ? "Open the draft" : "Open"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Answer({ e, onNavigate }: { e: CopilotEntry; onNavigate: () => void }) {
  if (e.pending) return <AiCard title="Answer" tag="AI + rules" state="ready" pending basis={BASIS} />;
  const charts = e.results.filter((r) => r.chart !== null && r.chart.data.length > 0).slice(0, 2);
  const seen = new Set<string>();
  const sources = e.results.flatMap((r) => r.sources).filter((s) => (seen.has(`${s.kind}-${s.id}`) ? false : (seen.add(`${s.kind}-${s.id}`), true))).slice(0, 6);
  const actionIds = new Set<string>();
  const actions = e.results.flatMap((r) => r.actions).filter((a) => (actionIds.has(a.id) ? false : (actionIds.add(a.id), true))).slice(0, 2);
  return (
    <div className="space-y-2">
      {e.mode === "ai" && (
        <AiCard
          title="Answer"
          tag="AI + rules"
          state="ready"
          model={e.usage?.model}
          basis={BASIS}
          generatedAt={e.at}
          footerExtra={e.usage !== null ? <span className="tabular-nums">{tokens(e.usage.inputTokens + e.usage.outputTokens)} tokens · {formatUsd(e.usage.costUsd)}</span> : undefined}
        >
          <p className="whitespace-pre-line">{e.text}</p>
          {e.strippedSentences > 0 && (
            <p className="mt-1.5 text-xs text-muted">
              {e.strippedSentences === 1 ? "One sentence was" : `${e.strippedSentences} sentences were`} removed: {e.strippedSentences === 1 ? "it carried" : "they carried"} a number the tools did not return ({e.stray.slice(0, 3).join(", ")}).
            </p>
          )}
        </AiCard>
      )}
      {e.mode === "rules" && (
        <section aria-label="Rules answer" className="space-y-1.5 rounded-panel border border-border p-3 text-sm">
          <header className="flex flex-wrap items-center gap-2">
            <RulesChip />
            <span className="font-medium">{e.results[0]?.title ?? "Answer"}</span>
          </header>
          <p className="text-xs text-muted">{e.note}. This answer comes straight from the records, with no AI text.</p>
          {e.results.flatMap((r) => r.summary).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </section>
      )}
      {e.mode === "none" && (
        <section aria-label="Not answered" className="rounded-panel border border-border p-3 text-sm">
          <p>{e.note}</p>
        </section>
      )}
      {charts.map((r) => (
        <Chart key={`${r.tool}-${r.title}`} r={r} />
      ))}
      <Sources list={sources} onNavigate={onNavigate} />
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Action key={a.id} a={a} onDone={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}

function Usage({ u }: { u: SessionUsage }) {
  return (
    <p className="text-xs text-muted tabular-nums" aria-label="This session's AI use">
      {u.calls === 0 ? "No AI calls yet this session." : `This session: ${u.answers} AI ${u.answers === 1 ? "answer" : "answers"} · ${tokens(u.inputTokens + u.outputTokens)} tokens · ${formatUsd(u.costUsd)}, counted in AI settings.`}
    </p>
  );
}

/**
 * The copilot inside the Ask panel (F11): questions about the records, answered by the model from typed tools that
 * compute every figure (AI + rules), or straight from the tools (Rules) when AI is off. Charts, sources and actions
 * come from the tool results, never from the model.
 */
export function Copilot({ onNavigate }: { onNavigate: () => void }) {
  const { role } = useSession();
  const c = useCopilot(role);
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const count = c.entries.length;
  const last = c.entries.at(-1);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [count, last?.pending]);
  // Ask runs on Gemini only (no Kissflow agent yet): without a key it is a work in progress, not a rules stand-in.
  const wip = c.reason === NEEDS_KEY_REASON;
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (wip || c.pending || c.checking || draft.trim() === "") return;
    void c.ask(draft);
    setDraft("");
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {wip && <NeedsKeyNotice feature="Ask" />}
        <p className={wip ? "hidden" : "text-xs text-muted"}>
          {c.checking
            ? "Checking the AI connection…"
            : c.reason === null
            ? `Answers are phrased by ${c.model ?? "Gemini"} from tools that compute every figure from your records. Actions always ask you to confirm.`
            : `AI is off: ${c.reason}. The suggested questions are answered straight from the records (Rules), with no AI text.`}
        </p>
        <Loaded slice={c.slice} label="Records for Ask">
          {() => (
            <>
              {c.entries.length > 0 && (
                <ol aria-label="Conversation" className="space-y-4">
                  {c.entries.map((e) => (
                    <li key={e.id} className="space-y-2">
                      <p className="ms-8 rounded-panel bg-surface px-3 py-2 text-sm">{e.question}</p>
                      <Answer e={e} onNavigate={onNavigate} />
                    </li>
                  ))}
                </ol>
              )}
              {!wip && c.suggestions.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs text-muted">{c.entries.length === 0 ? "Try asking" : "More questions"}</p>
                  <ul aria-label="Suggested questions" className="flex flex-wrap gap-1.5">
                    {c.suggestions.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          disabled={c.pending || c.checking}
                          onClick={() => void c.ask(s.question, s)}
                          className="rounded-control border border-ai-border px-2 py-1 text-start text-sm text-ink hover:bg-ai-soft disabled:opacity-50"
                        >
                          {s.question}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </Loaded>
        <div ref={endRef} />
      </div>
      <form onSubmit={submit} className="space-y-1.5 border-t border-border p-3">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="ask-input"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) submit(e);
            }}
            disabled={wip}
            placeholder={wip ? "Ask needs a Gemini or other LLM API key" : "Ask about claims, disputes, envelopes, promotions or agents"}
            className="min-w-0 flex-1 resize-none rounded-control border border-border bg-bg p-2 text-sm"
          />
          <Button type="submit" variant="primary" size="sm" icon={<SendHorizontal />} disabled={wip || c.pending || c.checking || draft.trim() === ""} loading={c.pending}>
            Send
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {c.checking ? null : wip ? <StatusChip tone="attention">Work in progress</StatusChip> : c.reason === null ? <StatusChip tone="ai">AI + rules</StatusChip> : <RulesChip label="Rules only" />}
          <Usage u={c.usage} />
        </div>
      </form>
    </div>
  );
}
