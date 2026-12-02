// The Gemini REST client (generateContent). The key never passes through here: a transport adds it, either the Vite
// proxy (dev and tests: server-side, from .env) or the bundled-key transport (Kissflow zip built with BUNDLE_AI_KEY=1,
// D21), which sends it in the x-goog-api-key header, never in the URL.
import { GroundingError } from "./facts";
import { AI_API_VERSION, AI_MODEL, AI_THINKING_LEVEL, AI_TIMEOUT_MS, costUsd, type AiFeature } from "./config";
import type { AgentSpec } from "./agents";

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** A feature's request and how to read its answer. `parse` throws (AiError or GroundingError) on an unusable answer. */
export interface AiPrompt<R> {
  feature: AiFeature;
  system: string;
  parts: Part[];
  /** OpenAPI-style response schema (Gemini structured output). */
  schema: Record<string, unknown>;
  temperature?: number;
  timeoutMs?: number;
  parse(json: unknown): R;
  /** The Kissflow Custom Agent that answers this prompt instead of Gemini, when the page can reach it (agents.ts). */
  agent?: AgentSpec;
}

export interface AiUsage {
  feature: AiFeature;
  model: string;
  inputTokens: number;
  /** Visible output plus thinking tokens: both bill as output. */
  outputTokens: number;
  thoughtsTokens: number;
  latencyMs: number;
  costUsd: number;
  attempts: number;
}

export interface AiResult<R> {
  value: R;
  usage: AiUsage;
}

export type AiFailure = "off" | "no_key" | "cap" | "timeout" | "http" | "network" | "blocked" | "malformed" | "ungrounded";

export class AiError extends Error {
  constructor(readonly reason: AiFailure, message: string, readonly usage?: AiUsage) {
    super(message);
  }
}

/** Posts one generateContent body. Returns the HTTP status and parsed JSON (null when the body is not JSON). */
export type Transport = (path: string, body: unknown, signal: AbortSignal) => Promise<{ status: number; json: unknown }>;

const readJson = async (r: Response): Promise<unknown> => {
  try {
    return await r.json();
  } catch {
    return null;
  }
};

/** Through the Vite dev proxy (`/ai-proxy`), which adds the key server-side. */
export function proxyTransport(base: string, fetchImpl: typeof fetch = fetch): Transport {
  return async (path, body, signal) => {
    const r = await fetchImpl(`${base}/${AI_API_VERSION}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    return { status: r.status, json: await readJson(r) };
  };
}

/** Straight to Google with the key in the x-goog-api-key header (D21). Never put the key in the URL. */
export function headerKeyTransport(key: string, fetchImpl: typeof fetch = fetch): Transport {
  return async (path, body, signal) => {
    const r = await fetchImpl(`https://generativelanguage.googleapis.com/${AI_API_VERSION}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal
    });
    return { status: r.status, json: await readJson(r) };
  };
}

export function requestBody(p: AiPrompt<unknown>): Record<string, unknown> {
  return {
    systemInstruction: { parts: [{ text: p.system }] },
    contents: [{ role: "user", parts: p.parts }],
    generationConfig: {
      temperature: p.temperature ?? 0.3,
      responseMimeType: "application/json",
      responseSchema: p.schema,
      thinkingConfig: { thinkingLevel: AI_THINKING_LEVEL }
    }
  };
}

/** A Gemini content part as the API returns it: text, a thought, or a function call (with its thought signature). */
export interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
}

export interface GeminiResponse {
  candidates?: Array<{ content?: { role?: string; parts?: GeminiPart[] }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
  error?: { message?: string; status?: string };
}

const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

/** The model's JSON answer; throws "malformed" when there is none or it does not parse. */
export function answerJson(res: GeminiResponse): unknown {
  if (res.promptFeedback?.blockReason !== undefined) throw new AiError("blocked", `The model refused the request (${res.promptFeedback.blockReason}).`);
  const text = (res.candidates?.[0]?.content?.parts ?? []).filter((p) => p.thought !== true).map((p) => p.text ?? "").join("").trim();
  if (text === "") throw new AiError("malformed", `The model returned no answer${res.candidates?.[0]?.finishReason !== undefined ? ` (${res.candidates[0].finishReason})` : ""}.`);
  const unfenced = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(unfenced);
  } catch {
    throw new AiError("malformed", "The model's answer is not valid JSON.");
  }
}

export interface CallOptions {
  transport: Transport;
  model?: string;
  now?: () => number;
  /** Test seam for the retry pause. */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * One generateContent round trip for any body: a timeout per attempt and one retry on a 5xx or a network failure.
 * Returns the raw response and its measured usage; the caller reads the answer (callGemini, the copilot's tool loop).
 */
export async function postGenerate(body: unknown, feature: AiFeature, o: CallOptions & { timeoutMs?: number }): Promise<{ res: GeminiResponse; usage: AiUsage }> {
  const model = o.model ?? AI_MODEL;
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const timeoutMs = o.timeoutMs ?? AI_TIMEOUT_MS.text;
  const started = now();
  let last: AiError | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let status = 0;
    let json: unknown = null;
    try {
      ({ status, json } = await o.transport(`models/${model}:generateContent`, body, ctl.signal));
    } catch (e) {
      clearTimeout(timer);
      last = ctl.signal.aborted ? new AiError("timeout", `The model did not answer within ${Math.round(timeoutMs / 1000)} s.`) : new AiError("network", `The model could not be reached (${e instanceof Error ? e.message : "network error"}).`);
      if (last.reason === "network" && attempt === 1) {
        await sleep(600);
        continue;
      }
      throw last;
    }
    clearTimeout(timer);
    const res = (json ?? {}) as GeminiResponse;
    if (status >= 500 && attempt === 1) {
      last = new AiError("http", `The model service failed (${status}).`);
      await sleep(600);
      continue;
    }
    if (status === 401 || status === 403) throw new AiError("no_key", "The model refused the key (not configured or not allowed).");
    if (status < 200 || status >= 300) throw new AiError("http", `The model service answered ${status}${res.error?.message !== undefined ? `: ${res.error.message.slice(0, 160)}` : ""}.`);
    const u = res.usageMetadata ?? {};
    const out = n(u.candidatesTokenCount) + n(u.thoughtsTokenCount);
    const usage: AiUsage = {
      feature,
      model: res.modelVersion ?? model,
      inputTokens: n(u.promptTokenCount),
      outputTokens: out,
      thoughtsTokens: n(u.thoughtsTokenCount),
      latencyMs: now() - started,
      costUsd: costUsd(n(u.promptTokenCount), out),
      attempts: attempt
    };
    return { res, usage };
  }
  throw last ?? new AiError("http", "The model service failed.");
}

/**
 * One feature call: a timeout per attempt and one retry on a 5xx or a network failure. Token usage comes back with
 * the answer (and with a parse failure, so the meter still counts what was spent).
 */
export async function callGemini<R>(p: AiPrompt<R>, o: CallOptions): Promise<AiResult<R>> {
  const { res, usage } = await postGenerate(requestBody(p), p.feature, { ...o, timeoutMs: p.timeoutMs });
  try {
    return { value: p.parse(answerJson(res)), usage };
  } catch (e) {
    if (e instanceof AiError) throw new AiError(e.reason, e.message, usage);
    throw new AiError(e instanceof GroundingError ? "ungrounded" : "malformed", e instanceof Error ? e.message : "The answer could not be read.", usage);
  }
}
