// React side of the copilot: the conversation per role and the session's token and cost totals (kept for this page
// session, so closing Ask keeps them), the AI or Rules path for each question, and the meter entry that feeds the
// AI settings cost table. AI output is never faked: with AI off, no key or an error, a suggested question is answered
// straight from its tool (Rules) and any other question says plainly that it needs AI.
import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import { useAiReason, useAiStatus } from "@/ai/useLiveAi";
import { callsInLastDay, readMeter, recordCall } from "@/ai/meter";
import { AI_DAILY_CALL_CAP, aiMode, NEEDS_KEY_REASON, notifyAiChange, transportFor } from "@/ai/runtime";
import { scopeFor } from "@/app/identity";
import type { RoleKey } from "@/domain/types";
import { browserStore } from "@/lib/storage";
import { toDubaiIso } from "@/lib/time";
import { useAsOf, useNow, useRealAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { askCopilot, CopilotError, meterUsage, type CopilotTurn, type CopilotUsage } from "./loop";
import { matchSuggestion, rulesAnswer, suggestionsFor, type Suggestion } from "./suggestions";
import { COPILOT_KEYS, type CopilotSlice, type ToolContext, type ToolResult } from "./tools";

export interface CopilotEntry {
  id: string;
  question: string;
  /** Demo-clock instant of the answer, canonical Dubai form. */
  at: string;
  pending: boolean;
  /** ai: the model phrased it · rules: straight from a tool · none: not answerable without AI. */
  mode: "ai" | "rules" | "none";
  text: string | null;
  results: ToolResult[];
  /** Why this answer is Rules or none, in plain words; null for an AI answer. */
  note: string | null;
  stray: string[];
  strippedSentences: number;
  usage: CopilotUsage | null;
}

export interface SessionUsage {
  answers: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

interface State {
  entries: Partial<Record<RoleKey, CopilotEntry[]>>;
  usage: SessionUsage;
}

let state: State = { entries: {}, usage: { answers: 0, calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 } };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
let seq = 0;

function upsert(role: RoleKey, entry: CopilotEntry): void {
  const list = state.entries[role] ?? [];
  const i = list.findIndex((e) => e.id === entry.id);
  set({ ...state, entries: { ...state.entries, [role]: i === -1 ? [...list, entry] : list.map((e) => (e.id === entry.id ? entry : e)) } });
}

function spend(u: CopilotUsage, answered: boolean): void {
  const s = state.usage;
  set({ ...state, usage: { answers: s.answers + (answered ? 1 : 0), calls: s.calls + u.calls, inputTokens: s.inputTokens + u.inputTokens, outputTokens: s.outputTokens + u.outputTokens, costUsd: s.costUsd + u.costUsd } });
}

/** Test seam: forget the session. */
export function resetCopilotSession(): void {
  set({ entries: {}, usage: { answers: 0, calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 } });
}

export function useCopilot(role: RoleKey) {
  const slice = useWorldSlice(COPILOT_KEYS);
  const asOf = useAsOf();
  const realAsOf = useRealAsOf();
  const now = useNow();
  const nowRef = useRef(now);
  nowRef.current = now;
  const reason = useAiReason("copilot");
  const status = useAiStatus();
  const snap = useSyncExternalStore(subscribe, () => state);
  const entries = snap.entries[role] ?? [];
  const ctx = useMemo<ToolContext | null>(() => (slice.data === undefined ? null : { role, asOf, realAsOf, scope: scopeFor(role, slice.data.people) }), [slice.data, role, asOf, realAsOf]);
  const suggestions = useMemo(() => (slice.data === undefined || ctx === null ? [] : suggestionsFor(role, slice.data, ctx)), [slice.data, ctx, role]);
  const pending = entries.some((e) => e.pending);

  const ask = useCallback(
    async (question: string, picked?: Suggestion) => {
      const q = question.trim();
      const w: CopilotSlice | undefined = slice.data;
      if (q === "" || w === undefined || ctx === null || status === undefined) return;
      const id = `ask-${++seq}`;
      const at = () => toDubaiIso(Math.floor(nowRef.current / 1000) * 1000);
      const base: CopilotEntry = { id, question: q, at: at(), pending: true, mode: "ai", text: null, results: [], note: null, stray: [], strippedSentences: 0, usage: null };
      upsert(role, base);
      const sug = picked ?? matchSuggestion(q, suggestions);
      const rules = (why: string): CopilotEntry =>
        sug !== null
          ? { ...base, pending: false, at: at(), mode: "rules", results: [rulesAnswer(sug, w, ctx)], note: why }
          : { ...base, pending: false, at: at(), mode: "none", note: `${why}. Without AI, Ask answers the suggested questions only, straight from the records.` };
      const capped = callsInLastDay(readMeter(browserStore), Date.now()) >= AI_DAILY_CALL_CAP;
      const transport = transportFor(aiMode());
      const off = reason ?? (capped ? "the daily AI call cap is reached" : transport === null ? NEEDS_KEY_REASON : null);
      if (off !== null || transport === null) {
        upsert(role, rules(`AI is off: ${off ?? "no transport"}`));
        return;
      }
      const history: CopilotTurn[] = entries.filter((e) => !e.pending && e.mode !== "none").map((e) => ({ question: e.question, answer: e.text ?? e.results.flatMap((r) => r.summary).join(" "), results: e.results }));
      try {
        const a = await askCopilot(q, { transport, world: w, ctx, history });
        recordCall(browserStore, "copilot", Date.now(), meterUsage(a.usage), null);
        spend(a.usage, true);
        upsert(role, { ...base, pending: false, at: at(), mode: "ai", text: a.text, results: a.results, stray: a.stray, strippedSentences: a.strippedSentences, usage: a.usage });
      } catch (e) {
        const err = e instanceof CopilotError ? e : null;
        if (err !== null) {
          recordCall(browserStore, "copilot", Date.now(), meterUsage(err.spent), err.reason);
          spend(err.spent, false);
        }
        upsert(role, rules(`AI not used: the model call failed (${e instanceof Error ? e.message.replace(/\.$/, "") : "error"})`));
      } finally {
        notifyAiChange();
      }
    },
    [slice.data, ctx, role, suggestions, reason, status, entries]
  );

  // Until the connection status is known, asking would fall back to Rules for no reason: the controls wait for it.
  return { slice, entries, suggestions, ask, pending, checking: status === undefined, reason, model: status?.model ?? null, usage: snap.usage };
}
