// How this page reaches Gemini, and whether it may: the transport for the build (dev proxy or the bundled key), the
// key status (never the key), the per-feature switches and the daily cap. Browser side; tests pass their own deps.
import { AI_FEATURES, AI_MODEL, AI_PROXY_BASE, type AiFeature } from "./config";
import { AiError, callGemini, headerKeyTransport, proxyTransport, type AiPrompt, type AiResult, type Transport } from "./gemini";
import { callsInLastDay, readMeter, recordCall, type MeterStore } from "./meter";
import { callAgent, type AgentTransport } from "./agents";
import { browserStore, type KeyValueStore } from "@/lib/storage";

declare const __PG_AI_KEY__: string;

/**
 * "proxy": the Vite dev server adds the key (dev, tests). "bundled": a zip built with BUNDLE_AI_KEY=1 (D21). "pasted": an
 * admin pasted a key in AI settings, kept in this browser only. "none": no key.
 */
export type AiMode = "proxy" | "bundled" | "pasted" | "none";

/** The reason a Gemini-only feature shows when there is no key: those features are a work in progress for now. */
export const NEEDS_KEY_REASON = "it needs a Gemini or other LLM API key, so it is a work in progress for now";

// ── A key an admin pastes in AI settings (this browser only, never in the bundle or a record) ─────────────────
const PASTED_KEY = "pg.ai.gemini-key.v1";

export function readPastedKey(store: KeyValueStore = browserStore): string {
  return (store.get(PASTED_KEY) ?? "").trim();
}

/** Saves the key in this browser, or removes it when empty. */
export function writePastedKey(key: string, store: KeyValueStore = browserStore): void {
  const k = key.trim();
  if (k === "") store.remove(PASTED_KEY);
  else store.set(PASTED_KEY, k);
  for (const l of listeners) l();
}
export type KeyStatus = "present" | "missing" | "stubbed";

/** The AI Settings record's daily call cap (seed: 400). */
export const AI_DAILY_CALL_CAP = 400;

const bundled = (): string => (typeof __PG_AI_KEY__ === "string" ? __PG_AI_KEY__ : "");

export function aiMode(): AiMode {
  if (import.meta.env.DEV) return "proxy";
  if (bundled() !== "") return "bundled";
  return readPastedKey() !== "" ? "pasted" : "none";
}

export function transportFor(mode: AiMode): Transport | null {
  if (mode === "proxy") return proxyTransport(AI_PROXY_BASE);
  if (mode === "bundled") return headerKeyTransport(bundled());
  if (mode === "pasted") return headerKeyTransport(readPastedKey());
  return null;
}

export interface AiStatus {
  mode: AiMode;
  key: KeyStatus;
  model: string;
  /** How the Kissflow agents are reached ("Kissflow agents (SDK)"), or null when they are not (then Gemini answers). */
  agents?: string | null;
}

/** Key status only: the proxy answers present, missing or stubbed (Playwright); a bundled build knows it has one. */
export async function fetchAiStatus(mode: AiMode = aiMode()): Promise<AiStatus> {
  if (mode === "none") return { mode, key: "missing", model: AI_MODEL };
  if (mode === "bundled" || mode === "pasted") return { mode, key: "present", model: AI_MODEL };
  try {
    const r = await fetch(`${AI_PROXY_BASE}/status`, { headers: { accept: "application/json" } });
    const j = (await r.json()) as { key?: unknown };
    const key: KeyStatus = j.key === "present" || j.key === "stubbed" ? j.key : "missing";
    return { mode, key, model: AI_MODEL };
  } catch {
    return { mode, key: "missing", model: AI_MODEL };
  }
}

// ── Per-feature switches (Admin · AI settings), kept in this browser ─────────────────────────────────────────
const SWITCH_KEY = "pg.ai.switches.v1";
const listeners = new Set<() => void>();

export function readSwitches(store: MeterStore): Record<AiFeature, boolean> {
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse(store.get(SWITCH_KEY) ?? "{}") as Record<string, unknown>;
  } catch {
    saved = {};
  }
  return Object.fromEntries(AI_FEATURES.map((f) => [f.key, saved[f.key] !== false])) as Record<AiFeature, boolean>;
}

export function writeSwitch(store: MeterStore, feature: AiFeature, on: boolean): void {
  store.set(SWITCH_KEY, JSON.stringify({ ...readSwitches(store), [feature]: on }));
  for (const l of listeners) l();
}

export function onAiChange(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export function notifyAiChange(): void {
  for (const l of listeners) l();
}

/**
 * Why AI will not be called for this feature now, in plain words; null when it may be. A feature with a Kissflow agent
 * needs no key once the agents are reachable.
 */
export function unavailableReason(status: AiStatus | undefined, on: boolean, hasAgent = false): string | null {
  if (status === undefined) return "checking the AI connection";
  if (hasAgent && typeof status.agents === "string") return on ? null : "switched off in AI settings";
  if (status.key === "stubbed") return "AI calls are stubbed in this test run";
  if (status.key === "missing") return NEEDS_KEY_REASON;
  if (!on) return "switched off in AI settings";
  return null;
}

export interface RunDeps {
  /** Gemini; null when this build has no key (agent features still run). */
  transport: Transport | null;
  /** The Kissflow agents; a prompt with an agent goes there when this is set. */
  agents?: AgentTransport | null;
  store: MeterStore;
  now?: () => number;
  cap?: number;
  /** Test seam for the agent poll pause. */
  sleep?: (ms: number) => Promise<void>;
}

/** One metered call: refuses past the daily cap, records tokens and cost whatever the outcome. */
export async function runAi<R>(p: AiPrompt<R>, d: RunDeps): Promise<AiResult<R>> {
  const now = d.now ?? Date.now;
  if (callsInLastDay(readMeter(d.store), now()) >= (d.cap ?? AI_DAILY_CALL_CAP)) throw new AiError("cap", "The daily AI call cap is reached.");
  try {
    const agents = d.agents ?? null;
    let r: AiResult<R>;
    if (p.agent !== undefined && agents !== null) r = await callAgent(p, agents, { now, sleep: d.sleep });
    else if (d.transport !== null) r = await callGemini(p, { transport: d.transport, now });
    else throw new AiError("no_key", "This build carries no AI key.");
    recordCall(d.store, p.feature, now(), r.usage, null);
    notifyAiChange();
    return r;
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("network", e instanceof Error ? e.message : "The call failed.");
    recordCall(d.store, p.feature, now(), err.usage, err.reason);
    notifyAiChange();
    throw err;
  }
}
