// React side of the AI features: the connection status, one metered call, and a live text that is generated once for
// the facts it explains, saved as a record (saveAiOutput) and reused while those facts hold. When AI is off, has no key
// or fails, the screen shows its stored or illustrative fallback with the reason (AI-CATALOGUE §0.6: never faked).
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { Actor, AiOutput, AiOutputKind, RecordRef } from "@/domain/types";
import { browserStore } from "@/lib/storage";
import { toDubaiIso } from "@/lib/time";
import { useNow } from "@/services/clock-context";
import { useServices } from "@/services/provider";
import type { AiFeature } from "./config";
import { AiError, type AiPrompt, type AiResult } from "./gemini";
import { aiMode, fetchAiStatus, onAiChange, readSwitches, runAi, transportFor, unavailableReason, type AiStatus, type RunDeps } from "./runtime";
import { agentTransport } from "./agentTransport";
import { AGENT_FEATURES } from "./agents";

export function useAiStatus(): AiStatus | undefined {
  return useQuery({
    queryKey: ["ai", "status"],
    queryFn: async () => ({ ...(await fetchAiStatus()), agents: (await agentTransport())?.label ?? null }),
    staleTime: Number.POSITIVE_INFINITY
  }).data;
}

/** Gemini (if this build has a key) and the Kissflow agents (if reachable) for one call. */
async function runDeps(): Promise<RunDeps> {
  return { transport: transportFor(aiMode()), agents: await agentTransport(), store: browserStore };
}

let switchesSnapshot = JSON.stringify(readSwitches(browserStore));
const subscribeSwitches = (l: () => void) =>
  onAiChange(() => {
    switchesSnapshot = JSON.stringify(readSwitches(browserStore));
    l();
  });

export function useAiSwitches(): Record<AiFeature, boolean> {
  const snap = useSyncExternalStore(subscribeSwitches, () => switchesSnapshot);
  return JSON.parse(snap) as Record<AiFeature, boolean>;
}

/** Null when this feature may call the model now; otherwise why not, in plain words. */
export function useAiReason(feature: AiFeature): string | null {
  const status = useAiStatus();
  const on = useAiSwitches()[feature];
  return unavailableReason(status, on, AGENT_FEATURES.has(feature));
}

const messageOf = (e: unknown): string => (e instanceof AiError || e instanceof Error ? e.message : "The model call failed.");

/** One metered call, not saved: for features whose record is written by the screen (the photo check). */
export function useAiCall<R>(feature: AiFeature) {
  const reason = useAiReason(feature);
  const m = useMutation({
    mutationFn: async (prompt: AiPrompt<R>): Promise<AiResult<R>> => {
      return runAi(prompt, await runDeps());
    }
  });
  return { reason, run: m.mutateAsync, pending: m.isPending, result: m.data ?? null, error: m.error === null ? null : messageOf(m.error), reset: m.reset };
}

/** Live texts already attempted in this session (auto mode tries once per record and facts, even on failure). */
const attempted = new Set<string>();

export interface LiveAiOptions<R> {
  feature: AiFeature;
  kind: AiOutputKind;
  recordRef: RecordRef | null;
  tag: AiOutput["tag"];
  basis: string;
  /** Fingerprint of the facts (facts.ts factsKey): a stored live text is reused only for the same facts. */
  factsKey: string;
  /** May be async (a document to fetch first); null when the facts are not ready. */
  prompt: () => AiPrompt<R> | null | Promise<AiPrompt<R> | null>;
  toText: (r: R) => { text: string; textAr: string | null };
  /** The structured answer, for screens that show more than the stored text in this session (the claim reader). */
  onValue?: (r: R) => void;
  by: Actor;
  /** Generate on view when nothing is stored for these facts (explanations); false for drafts a person asks for. */
  auto?: boolean;
}

export interface LiveAi {
  /** The stored live output for these facts, newest first. */
  live: AiOutput | null;
  pending: boolean;
  error: string | null;
  /** Why the model is not used now; null when it can be. */
  reason: string | null;
  /** True when the card generates on view (explanations); false for drafts a person asks for. */
  auto: boolean;
  generate: () => void;
}

export function useLiveAi<R>(o: LiveAiOptions<R>): LiveAi {
  const s = useServices();
  const now = useNow();
  const reason = useAiReason(o.feature);
  const ref = o.recordRef;
  const stored = useQuery({
    queryKey: ["learning", "aiOutputs", "live", ref?.kind ?? "", ref?.id ?? "", o.kind],
    queryFn: () => (ref === null ? Promise.resolve([] as AiOutput[]) : s.learning.aiOutputs({ recordRef: ref, kind: o.kind })),
    enabled: ref !== null
  });
  const live = (stored.data ?? []).filter((x) => x.live?.factsKey === o.factsKey).sort((a, b) => b.generatedAt.localeCompare(a.generatedAt) || b.id.localeCompare(a.id))[0] ?? null;
  const opts = useRef(o);
  opts.current = o;
  const nowRef = useRef(now);
  nowRef.current = now;
  const m = useMutation({
    mutationFn: async (): Promise<AiOutput | null> => {
      const c = opts.current;
      const prompt = await c.prompt();
      if (prompt === null || c.recordRef === null) return null;
      const r = await runAi(prompt, await runDeps());
      c.onValue?.(r.value);
      const { text, textAr } = c.toText(r.value);
      return s.learning.saveAiOutput(
        {
          kind: c.kind,
          recordRef: c.recordRef,
          tag: c.tag,
          state: "ready",
          model: r.usage.model,
          basis: c.basis,
          generatedAt: toDubaiIso(Math.floor(nowRef.current / 1000) * 1000),
          text,
          textAr,
          live: { factsKey: c.factsKey, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, latencyMs: Math.round(r.usage.latencyMs) }
        },
        c.by
      );
    }
  });
  const attemptKey = `${o.feature}:${ref?.kind}:${ref?.id}:${o.kind}:${o.factsKey}`;
  const auto = o.auto !== false;
  useEffect(() => {
    if (!auto || reason !== null || ref === null || !stored.isSuccess || live !== null || attempted.has(attemptKey)) return;
    attempted.add(attemptKey);
    m.mutate();
  }, [auto, reason, ref, stored.isSuccess, live, attemptKey, m]);
  const generate = useCallback(() => {
    attempted.add(attemptKey);
    m.mutate();
  }, [attemptKey, m]);
  return { live, pending: m.isPending, error: m.error === null ? null : messageOf(m.error), reason, auto, generate };
}
