// The AI cost meter: every call's tokens, latency and outcome, measured from the API's usage report and priced at
// Google's list price (config.ts). Kept per browser (localStorage, wrapped); the Admin AI settings page reads it.
import { AI_FEATURES, type AiFeature } from "./config";
import type { AiFailure, AiUsage } from "./gemini";

export interface MeterEntry {
  at: number;
  feature: AiFeature;
  ok: boolean;
  failure: AiFailure | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd: number;
}

export interface MeterStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

const KEY = "pg.ai.meter.v1";
const KEEP = 500;

export function readMeter(store: MeterStore): MeterEntry[] {
  try {
    const raw = store.get(KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MeterEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordCall(store: MeterStore, feature: AiFeature, at: number, usage: AiUsage | undefined, failure: AiFailure | null): MeterEntry {
  const e: MeterEntry = { at, feature, ok: failure === null, failure, inputTokens: usage?.inputTokens ?? 0, outputTokens: usage?.outputTokens ?? 0, latencyMs: usage?.latencyMs ?? 0, costUsd: usage?.costUsd ?? 0 };
  store.set(KEY, JSON.stringify([...readMeter(store), e].slice(-KEEP)));
  return e;
}

export function clearMeter(store: MeterStore): void {
  store.set(KEY, "[]");
}

export interface MeterRow {
  feature: AiFeature;
  label: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  avgLatencyMs: number | null;
}

export function meterSummary(entries: readonly MeterEntry[]): { rows: MeterRow[]; total: Omit<MeterRow, "feature" | "label"> } {
  const rows = AI_FEATURES.map((f): MeterRow => {
    const xs = entries.filter((e) => e.feature === f.key);
    const ok = xs.filter((e) => e.ok);
    return {
      feature: f.key,
      label: f.label,
      calls: xs.length,
      failed: xs.length - ok.length,
      inputTokens: xs.reduce((a, e) => a + e.inputTokens, 0),
      outputTokens: xs.reduce((a, e) => a + e.outputTokens, 0),
      costUsd: xs.reduce((a, e) => a + e.costUsd, 0),
      avgLatencyMs: ok.length === 0 ? null : ok.reduce((a, e) => a + e.latencyMs, 0) / ok.length
    };
  });
  const okAll = entries.filter((e) => e.ok);
  return {
    rows,
    total: {
      calls: entries.length,
      failed: entries.length - okAll.length,
      inputTokens: rows.reduce((a, r) => a + r.inputTokens, 0),
      outputTokens: rows.reduce((a, r) => a + r.outputTokens, 0),
      costUsd: rows.reduce((a, r) => a + r.costUsd, 0),
      avgLatencyMs: okAll.length === 0 ? null : okAll.reduce((a, e) => a + e.latencyMs, 0) / okAll.length
    }
  };
}

/** Calls in the 24 hours before `now` (the daily cap, AI-CATALOGUE §2 safety). */
export function callsInLastDay(entries: readonly MeterEntry[], now: number): number {
  return entries.filter((e) => e.at > now - 86_400_000).length;
}

export const formatUsd = (x: number): string => (x < 0.01 ? `$${x.toFixed(4)}` : `$${x.toFixed(3)}`);
