// Kissflow Custom Agents for the AI features (docs/KISSFLOW-AGENTS-MIGRATION.md). Six agents on
// Promotion_Management_POC_A00 run server-side in Kissflow as the signed-in user, so no AI key is needed for them.
// Each prompt builder (features.ts) attaches an AgentSpec: the agent's inputs, and how its answer maps back to the JSON
// the feature's own `parse` already checks. Every grounding check and rule stays in code; only the model call moves.
// Copilot (F11) and Voice (F12) have no agent and stay on Gemini.
import type { AiFeature } from "./config";
import type { Fact } from "./facts";
import { factsBlock } from "./facts";
import { AiError, type AiPrompt, type AiResult, type AiUsage } from "./gemini";
import { GroundingError } from "./facts";

/** The agents as provisioned on 2 Dec 2026 (read back Ready). */
export const AGENTS = {
  claimReader: { id: "AgEdgg48MNOP", name: "Claim Document Reader" },
  shelfPhoto: { id: "AgEdgg4_E7Oa", name: "Shelf Photo Inspector" },
  approvalBrief: { id: "AgEdgg4v1VPg", name: "Approval Brief Writer" },
  disputeLetter: { id: "AgEdgg5kJtul", name: "Dispute Letter Drafter" },
  termsTranslator: { id: "AgEdgg6IKOMh", name: "Trade Terms Translator" },
  explainer: { id: "AgEdgg6q7zjE", name: "Governance Explainer" }
} as const;
export type AgentKey = keyof typeof AGENTS;

/** Features whose prompts carry an agent (features.ts). Copilot and voice stay on Gemini. */
export const AGENT_FEATURES: ReadonlySet<AiFeature> = new Set<AiFeature>([
  "claimReader", "matchExplainer", "disputeDrafter", "partnerPhotoCheck", "packNarrative", "reviewVerdict", "nextCycleRationale",
  "forecastExplainer", "guardianNote", "fundsRiskNote", "approvalBrief", "termsTranslator", "photoCheck", "selfTest"
]);

export type AgentInput = string | number | boolean;
export interface AgentFile {
  mimeType: string;
  base64: string;
  name: string;
}
/** What Kissflow returns for an uploaded file; the agent input wants these keys. */
export interface UploadedFile {
  Key: string;
  FileName: string;
  Size: number;
}

export interface AgentSpec {
  agent: AgentKey;
  inputs: Record<string, AgentInput>;
  /** The one attachment input, if the agent reads a file. */
  file?: { input: string; doc: AgentFile };
  /** The agent's first output item → the JSON the feature's parse expects. */
  toJson(item: Record<string, unknown>): unknown;
}

export type AgentRunStatus = "Queued" | "NotStarted" | "Running" | "Completed" | "Failed";

/** How this page reaches the agents: the Kissflow SDK inside Kissflow, or the dev proxy in local development. */
export interface AgentTransport {
  readonly label: string;
  upload(doc: AgentFile): Promise<UploadedFile>;
  execute(agentId: string, inputData: Record<string, unknown>): Promise<{ executionId: string }>;
  execution(agentId: string, executionId: string): Promise<{ status: AgentRunStatus; items: Array<Record<string, unknown>>; error: string | null }>;
}

// ── Input helpers ─────────────────────────────────────────────────────────────────────────────────────────────
export const factsInput = (facts: readonly Fact[]): string => factsBlock(facts);
export const findingsInput = (findings: readonly string[]): string => findings.map((f) => `- ${f}`).join("\n");
export const linesOf = (s: unknown): string[] => (typeof s === "string" ? s.split(/\r?\n/).map((x) => x.trim()).filter((x) => x !== "") : []);

/** A JSON text output (agents return rows this way; the builder caps output items at 10). */
export function jsonText(s: unknown, what: string): unknown {
  if (typeof s !== "string" || s.trim() === "") throw new AiError("malformed", `The agent returned no ${what}.`);
  const unfenced = s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(unfenced);
  } catch {
    throw new AiError("malformed", `The agent's ${what} is not valid JSON.`);
  }
}

const str = (x: unknown): string => (typeof x === "string" ? x : "");
const numOrNull = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

// ── Output mappings (pure; unit-tested) ────────────────────────────────────────────────────────────────────────
export function claimReaderJson(item: Record<string, unknown>): unknown {
  const lines = jsonText(item.lines_json, "claim lines");
  return {
    documentNumber: str(item.doc_number),
    retailer: str(item.retailer),
    languages: str(item.languages).split(",").map((l) => l.trim()).filter((l) => l !== ""),
    // A number output cannot be empty: total_found says whether the 0 is real.
    documentTotal: item.total_found === false ? null : numOrNull(item.document_total),
    lines: Array.isArray(lines)
      ? lines.map((l) => {
          const o = (l ?? {}) as Record<string, unknown>;
          return { lineNo: o.line_no, retailerRef: o.retailer_ref, description: o.description, quantity: o.quantity ?? null, amount: o.amount, confidence: o.confidence };
        })
      : lines,
    note: str(item.note)
  };
}

export function photoJson(item: Record<string, unknown>, withPrice: boolean): unknown {
  return {
    displayPresent: item.display_present,
    skusSeen: linesOf(item.skus_seen),
    ...(withPrice ? { priceTagRead: item.price_tag_found === true ? numOrNull(item.price_tag_read) : null } : {}),
    confidence: item.confidence,
    note: str(item.note)
  };
}

export function termsJson(item: Record<string, unknown>): unknown {
  return { clauses: jsonText(item.clauses_ar_json, "translated clauses") };
}

const EXT: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" };

/**
 * The file name an agent accepts: Kissflow checks the type by the extension (a name without ".pdf" fails the run with
 * KISSFLOW_ERROR_20417), so the name is made safe and given the extension of its MIME type.
 */
export function agentFileName(doc: AgentFile): string {
  const ext = EXT[doc.mimeType] ?? "bin";
  const base = doc.name.replace(/\.(pdf|png|jpe?g)$/i, "").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "document";
  return `${base}.${ext}`;
}

// ── The call ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Agent runs take 5–20 s; Kissflow gives a run about 5 minutes. */
export const AGENT_TIMEOUT_MS = 120_000;
const POLL_MS = 1_500;

export interface AgentCallOptions {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

function usageOf(p: AiPrompt<unknown>, spec: AgentSpec, latencyMs: number): AiUsage {
  return { feature: p.feature, model: `Kissflow agent · ${AGENTS[spec.agent].name}`, inputTokens: 0, outputTokens: 0, thoughtsTokens: 0, latencyMs, costUsd: 0, attempts: 1 };
}

const message = (e: unknown, fallback: string): string => (e instanceof Error && e.message !== "" ? e.message : fallback);

/**
 * One agent run for a feature prompt: upload the file (if any), execute once (never retried: Kissflow may already
 * have started it), wait for the result, then hand the mapped answer to the feature's own parse.
 */
export async function callAgent<R>(p: AiPrompt<R>, t: AgentTransport, o: AgentCallOptions = {}): Promise<AiResult<R>> {
  const spec = p.agent;
  if (spec === undefined) throw new AiError("off", "This feature has no Kissflow agent.");
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const timeoutMs = o.timeoutMs ?? AGENT_TIMEOUT_MS;
  const started = now();
  const { id } = AGENTS[spec.agent];
  const inputData: Record<string, unknown> = { ...spec.inputs };
  if (spec.file !== undefined) {
    try {
      inputData[spec.file.input] = await t.upload({ ...spec.file.doc, name: agentFileName(spec.file.doc) });
    } catch (e) {
      throw new AiError("network", `The file could not be uploaded to Kissflow (${message(e, "upload failed")}).`);
    }
  }
  let executionId: string;
  try {
    ({ executionId } = await t.execute(id, inputData));
  } catch (e) {
    throw new AiError("http", `The Kissflow agent did not accept the run (${message(e, "request failed")}).`);
  }
  let misses = 0;
  for (;;) {
    if (now() - started > timeoutMs) throw new AiError("timeout", `The Kissflow agent did not finish within ${Math.round(timeoutMs / 1000)} s.`, usageOf(p, spec, now() - started));
    await sleep(POLL_MS);
    let run: Awaited<ReturnType<AgentTransport["execution"]>>;
    try {
      run = await t.execution(id, executionId);
      misses = 0;
    } catch (e) {
      // A missed read is retried (the run itself never is); five in a row means the result cannot be read.
      if (++misses >= 5) throw new AiError("network", `The Kissflow agent's result could not be read (${message(e, "read failed")}).`, usageOf(p, spec, now() - started));
      continue;
    }
    if (run.status === "Failed") throw new AiError("http", `The Kissflow agent run failed${run.error !== null ? `: ${run.error}` : ""}.`, usageOf(p, spec, now() - started));
    if (run.status !== "Completed") continue;
    const usage = usageOf(p, spec, now() - started);
    const item = run.items[0];
    if (item === undefined) throw new AiError("malformed", "The Kissflow agent returned no answer.", usage);
    try {
      return { value: p.parse(spec.toJson(item)), usage };
    } catch (e) {
      if (e instanceof AiError) throw new AiError(e.reason, e.message, usage);
      throw new AiError(e instanceof GroundingError ? "ungrounded" : "malformed", message(e, "The answer could not be read."), usage);
    }
  }
}

// ── Transports ────────────────────────────────────────────────────────────────────────────────────────────────
/** Raw REST as the current user: kf.api inside Kissflow, the dev proxy locally. */
export type RestCall = (method: "GET" | "POST", path: string, body?: unknown) => Promise<unknown>;

export function parseExecution(r: unknown): { status: AgentRunStatus; items: Array<Record<string, unknown>>; error: string | null } {
  const o = (r ?? {}) as { Status?: unknown; Output?: { items?: unknown }; Error?: unknown; error?: unknown; en_message?: unknown };
  const status = (["Queued", "NotStarted", "Running", "Completed", "Failed"] as const).find((s) => s === o.Status) ?? "Running";
  const items = Array.isArray(o.Output?.items) ? (o.Output.items as Array<Record<string, unknown>>) : [];
  const err = [o.Error, o.error, o.en_message].find((x) => (typeof x === "string" && x !== "") || (x !== null && typeof x === "object"));
  // Kissflow reports a failed run as { Code, Retryable, Details: { InputKey } }.
  const text = (e: unknown): string | null => {
    if (typeof e === "string") return e;
    if (e === null || typeof e !== "object") return null;
    const x = e as { Code?: unknown; Message?: unknown; Details?: { InputKey?: unknown } };
    const parts = [typeof x.Message === "string" ? x.Message : null, typeof x.Code === "string" ? x.Code : null, typeof x.Details?.InputKey === "string" ? `input ${x.Details.InputKey}` : null].filter((y) => y !== null);
    return parts.length > 0 ? parts.join(", ") : null;
  };
  return { status, items, error: text(err) };
}

export function restAgentTransport(label: string, appId: string, call: RestCall, upload: (doc: AgentFile) => Promise<UploadedFile>): AgentTransport {
  const base = (agentId: string) => `/application/2/{acc}/${appId}/sdk/agent/${encodeURIComponent(agentId)}`;
  return {
    label,
    upload,
    async execute(agentId, inputData) {
      const r = (await call("POST", `${base(agentId)}/execute`, { InputData: inputData })) as { ExecutionId?: unknown; en_message?: unknown };
      if (typeof r?.ExecutionId !== "string") throw new Error(typeof r?.en_message === "string" ? r.en_message : "no execution id");
      return { executionId: r.ExecutionId };
    },
    async execution(agentId, executionId) {
      return parseExecution(await call("GET", `${base(agentId)}/execution/${encodeURIComponent(executionId)}`));
    }
  };
}

export function base64ToFile(doc: AgentFile): File {
  const bin = atob(doc.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], doc.name, { type: doc.mimeType });
}

/** kf.client.uploadFile answers `{ key, name, size, ... }`; the agent input wants `{ Key, FileName, Size }`. */
export function uploadedFrom(r: unknown, doc: AgentFile): UploadedFile {
  const o = (r ?? {}) as Record<string, unknown>;
  const key = o.key ?? o.Key;
  if (typeof key !== "string" || key === "") throw new Error("Kissflow returned no file key");
  const size = typeof o.size === "number" ? o.size : typeof o.Size === "number" ? o.Size : Math.floor((doc.base64.length * 3) / 4);
  const name = typeof o.name === "string" ? o.name : typeof o.FileName === "string" ? o.FileName : doc.name;
  return { Key: key, FileName: name, Size: size };
}
