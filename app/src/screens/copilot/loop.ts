// The copilot's tool-calling loop (F11, Phase 10): Gemini function calling over the typed tools. The model picks
// tools and phrases the answer; code runs the tools and then refuses every figure the tools did not return (the
// Phase 7 numeric guard, numbersIn): a sentence carrying such a number is stripped, and an answer with nothing left is
// refused, so the panel shows the Rules answer instead. Pure apart from the transport the caller passes.
import { AI_MODEL, AI_THINKING_LEVEL, costUsd } from "@/ai/config";
import { GroundingError, numbersIn } from "@/ai/facts";
import { AiError, postGenerate, type GeminiPart, type Transport } from "@/ai/gemini";
import { ROLES } from "@/app/roles";
import { modelView, runTool, TOOL_DECLARATIONS, type CopilotSlice, type ToolContext, type ToolResult } from "./tools";

/** Tool rounds before the model must answer; a model still calling tools after this is refused. */
export const MAX_TOOL_ROUNDS = 4;
/** Tool calls per question, in all rounds. */
export const MAX_TOOL_CALLS = 6;

export interface CopilotUsage {
  model: string;
  /** generateContent round trips for this question. */
  calls: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd: number;
}

export interface CopilotTurn {
  question: string;
  /** The answer text shown (AI or Rules), for follow-up questions. */
  answer: string;
  results: ToolResult[];
}

export interface CopilotAiAnswer {
  text: string;
  results: ToolResult[];
  /** Numbers the guard found outside the tool results; each stripped sentence carried at least one. */
  stray: string[];
  strippedSentences: number;
  usage: CopilotUsage;
}

export interface CopilotDeps {
  transport: Transport;
  world: CopilotSlice;
  ctx: ToolContext;
  /** Earlier turns in this conversation, oldest first (the last two are sent). */
  history?: readonly CopilotTurn[];
  model?: string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export function systemPrompt(ctx: ToolContext): string {
  const role = ROLES[ctx.role];
  return [
    "You are Ask, the copilot inside Promotion Governance, the trade-promotion app of Crescent Bay Distribution, a distributor in the UAE. All companies and people are fictional.",
    `The user is ${role.person}, ${role.title} (${role.label} role${role.side === "external" ? `, at ${role.org}: they see only the records of ${role.org}` : ""}).`,
    "Answer questions about the records by calling the tools. Code computed every figure in the tool results; you only explain them.",
    "Rules:",
    "1. Every amount, count, percentage, day count or reference in your answer must be copied exactly as a tool result shows it (for example AED 69,000 or 95.4%). Never calculate, round, add up, compare by subtraction or estimate a figure yourself. If a figure you want is not in a tool result, leave it out.",
    "2. 'This quarter' or 'recently' means the last 90 days (the tools' default period); say 'in the last 90 days'.",
    "3. At most three short sentences of plain text: no markdown, no tables, no lists. When a tool returns a ranking, name the top entries in rank order with their figures (up to three). The app shows the chart and the source records under your answer, and offers any action with a confirm step.",
    "4. You cannot change records. Never decide, recommend or promise to settle, approve, pay or write off money: those decisions are rules and people.",
    "5. If the tools cannot answer, say so in one sentence and name what you can answer: over-claims by retailer, envelope positions, the exception queue, a promotion's summary, a claim's status, disputes due, agent runs and returns by mechanic.",
    "6. No calendar dates unless a tool result shows them. Plain, specific business English in sentence case. Never use the words successfully, seamless, unlock or please."
  ].join("\n");
}

type Content = { role: "user" | "model"; parts: Array<Record<string, unknown>> };

function historyContents(history: readonly CopilotTurn[]): Content[] {
  return history.slice(-2).flatMap((t): Content[] => [
    { role: "user", parts: [{ text: t.question }] },
    { role: "model", parts: [{ text: t.answer }] }
  ]);
}

export function requestBodyFor(system: string, contents: readonly Content[]): Record<string, unknown> {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
    toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    generationConfig: { temperature: 0.3, thinkingConfig: { thinkingLevel: AI_THINKING_LEVEL } }
  };
}

/** Every number the tool results carry (their figures, references and arguments), normalised the way numbersIn reads text. */
export function allowedNumbers(results: readonly ToolResult[]): Set<string> {
  return new Set(results.flatMap((r) => numbersIn([JSON.stringify(modelView(r)), JSON.stringify(r.args), ...r.summary].join(" "))));
}

/**
 * The numeric guard on a copilot answer: sentences carrying a number that no tool result contains are stripped (list
 * numbering at the start of a line is allowed, as in Phase 7). Throws GroundingError when nothing is left.
 */
export function guardAnswer(raw: string, results: readonly ToolResult[]): { text: string; stray: string[]; strippedSentences: number } {
  const allowed = allowedNumbers(results);
  const stray: string[] = [];
  let stripped = 0;
  const lines = raw
    .replace(/\*\*|__|`/g, "")
    .split(/\n+/)
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+(?=\S)/)
        .filter((sentence) => {
          const bad = numbersIn(sentence.replace(/^\s*(?:[-*•]\s*)?\d{1,2}[.)]\s/, "")).filter((n) => !allowed.has(n));
          if (bad.length === 0) return true;
          stray.push(...bad);
          stripped += 1;
          return false;
        })
        .join(" ")
        .trim()
    )
    .filter((line) => line !== "");
  const text = lines.join("\n").trim();
  const uniq = [...new Set(stray)];
  if (text === "") throw new GroundingError(`the model wrote ${uniq.length === 1 ? "a number" : "numbers"} not in the tool results (${uniq.slice(0, 3).join(", ")})`);
  return { text, stray: uniq, strippedSentences: stripped };
}

const addUsage = (u: CopilotUsage, x: { model: string; inputTokens: number; outputTokens: number; latencyMs: number; costUsd: number }): CopilotUsage => ({
  model: x.model,
  calls: u.calls + 1,
  inputTokens: u.inputTokens + x.inputTokens,
  outputTokens: u.outputTokens + x.outputTokens,
  latencyMs: u.latencyMs + x.latencyMs,
  costUsd: u.costUsd + x.costUsd
});

export const emptyUsage = (model = AI_MODEL): CopilotUsage => ({ model, calls: 0, inputTokens: 0, outputTokens: 0, latencyMs: 0, costUsd: 0 });

/** The AiUsage-shaped view of a question's usage, for the AI settings meter (one entry per question). */
export function meterUsage(u: CopilotUsage) {
  return { feature: "copilot" as const, model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, thoughtsTokens: 0, latencyMs: u.latencyMs, costUsd: costUsd(u.inputTokens, u.outputTokens), attempts: u.calls };
}

/** Errors carry the usage spent so far, so the meter counts it. */
export class CopilotError extends AiError {
  constructor(reason: AiError["reason"], message: string, readonly spent: CopilotUsage) {
    super(reason, message);
  }
}

/**
 * One question: tool call → result → … → final text, then the numeric guard. Every tool the model calls runs on the
 * role's scoped world; unknown tools and bad arguments come back to the model as refusals it can read.
 */
export async function askCopilot(question: string, d: CopilotDeps): Promise<CopilotAiAnswer> {
  const system = systemPrompt(d.ctx);
  const contents: Content[] = [...historyContents(d.history ?? []), { role: "user", parts: [{ text: question }] }];
  const results: ToolResult[] = [];
  let usage = emptyUsage(d.model);
  let toolCalls = 0;
  const fail = (e: unknown): never => {
    if (e instanceof CopilotError) throw e;
    if (e instanceof AiError) throw new CopilotError(e.reason, e.message, e.usage !== undefined ? addUsage(usage, e.usage) : usage);
    if (e instanceof GroundingError) throw new CopilotError("ungrounded", e.message, usage);
    throw new CopilotError("malformed", e instanceof Error ? e.message : "The answer could not be read.", usage);
  };
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const { res, usage: u } = await postGenerate(requestBodyFor(system, contents), "copilot", { transport: d.transport, model: d.model, now: d.now, sleep: d.sleep });
      usage = addUsage(usage, u);
      if (res.promptFeedback?.blockReason !== undefined) throw new AiError("blocked", `The model refused the question (${res.promptFeedback.blockReason}).`);
      const cand = res.candidates?.[0];
      const parts: GeminiPart[] = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
      const calls = parts.filter((p) => typeof p.functionCall?.name === "string");
      if (calls.length > 0) {
        if (round === MAX_TOOL_ROUNDS) throw new AiError("malformed", "The model kept calling tools without answering.");
        toolCalls += calls.length;
        if (toolCalls > MAX_TOOL_CALLS) throw new AiError("malformed", `The model asked for more than ${MAX_TOOL_CALLS} tool calls.`);
        // The model's turn goes back exactly as it came (thought signatures included), then one response per call.
        contents.push({ role: "model", parts: parts as Array<Record<string, unknown>> });
        const responses = calls.map((p) => {
          const call = p.functionCall ?? {};
          const r = runTool(call.name ?? "", call.args ?? {}, d.world, d.ctx);
          results.push(r);
          return { functionResponse: { ...(call.id !== undefined ? { id: call.id } : {}), name: call.name, response: { result: modelView(r) } } };
        });
        contents.push({ role: "user", parts: responses });
        continue;
      }
      const text = parts.filter((p) => p.thought !== true && typeof p.text === "string").map((p) => p.text ?? "").join("").trim();
      if (text === "") throw new AiError("malformed", `The model returned no answer${cand?.finishReason !== undefined ? ` (${cand.finishReason})` : ""}.`);
      const guarded = guardAnswer(text, [...results, ...(d.history ?? []).slice(-2).flatMap((t) => t.results)]);
      return { text: guarded.text, results, stray: guarded.stray, strippedSentences: guarded.strippedSentences, usage };
    }
    throw new AiError("malformed", "The model kept calling tools without answering.");
  } catch (e) {
    return fail(e);
  }
}
