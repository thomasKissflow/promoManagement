import { describe, expect, it } from "vitest";
import { AI_MODEL, costUsd } from "@/ai/config";
import { GroundingError } from "@/ai/facts";
import type { Transport } from "@/ai/gemini";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { askCopilot, CopilotError, guardAnswer, MAX_TOOL_ROUNDS, meterUsage, systemPrompt } from "./loop";
import { runTool, type ToolContext } from "./tools";

const w = buildSeedWorld();
const ctx: ToolContext = { role: "executive", asOf: DEMO_DESIGN_NOW, realAsOf: DEMO_DESIGN_NOW, scope: {} };
const usage = { promptTokenCount: 800, candidatesTokenCount: 30, thoughtsTokenCount: 20 };
const noSleep = async () => undefined;

type Reply = { status: number; json: unknown } | Error;
const call = (name: string, args: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): Reply => ({
  status: 200,
  json: { candidates: [{ content: { role: "model", parts: [{ functionCall: { name, args }, thoughtSignature: "sig-1", ...extra }] }, finishReason: "STOP" }], usageMetadata: usage, modelVersion: AI_MODEL }
});
const text = (t: string): Reply => ({ status: 200, json: { candidates: [{ content: { role: "model", parts: [{ text: t }] }, finishReason: "STOP" }], usageMetadata: usage, modelVersion: AI_MODEL } });

function transport(replies: Reply[]) {
  const sent: Array<Record<string, unknown>> = [];
  const t: Transport = async (_path, body) => {
    sent.push(JSON.parse(JSON.stringify(body)) as Record<string, unknown>);
    const r = replies.shift();
    if (r === undefined) throw new Error("no more replies");
    if (r instanceof Error) throw r;
    return r;
  };
  return { t, sent };
}

const ACT1 = "Palmgate Hypermarkets over-claimed most in the last 90 days, AED 69,000. Souqline Cash & Carry follows with AED 6,000, then Dunefresh Supermarkets with AED 3,400.";

describe("the copilot's tool-calling loop (mocked Gemini transport)", () => {
  it("tool call → result → final text: runs the tool, sends its result back with the thought signature, keeps the text", async () => {
    const { t, sent } = transport([call("over_claims_by_partner", { period: "last_90_days" }), text(ACT1)]);
    const a = await askCopilot("Which retailer over-claimed most this quarter?", { transport: t, world: w, ctx, sleep: noSleep });
    expect(a.text).toBe(ACT1);
    expect(a.results.map((r) => r.tool)).toEqual(["over_claims_by_partner"]);
    expect(a.results[0].chart?.data.map((d) => d.display)).toEqual(["AED 69,000", "AED 6,000", "AED 3,400"]);
    expect(a.strippedSentences).toBe(0);
    // Two round trips: the declarations and the question, then the model's call echoed with the function response.
    expect(sent).toHaveLength(2);
    expect((sent[0].tools as Array<{ functionDeclarations: unknown[] }>)[0].functionDeclarations).toHaveLength(8);
    const second = sent[1].contents as Array<{ role: string; parts: Array<Record<string, unknown>> }>;
    expect(second.map((c) => c.role)).toEqual(["user", "model", "user"]);
    expect(second[1].parts[0]).toMatchObject({ functionCall: { name: "over_claims_by_partner" }, thoughtSignature: "sig-1" });
    const response = second[2].parts[0].functionResponse as { name: string; response: { result: { partners: Array<{ retailer: string; overClaimed: string }> } } };
    expect(response.name).toBe("over_claims_by_partner");
    expect(response.response.result.partners[0]).toEqual({ rank: 1, retailer: "Palmgate Hypermarkets", overClaimed: "AED 69,000", largestClaim: "DN-PG-2291" });
    expect(a.usage).toMatchObject({ calls: 2, inputTokens: 1_600, outputTokens: 100, costUsd: costUsd(800, 50) * 2 });
    expect(meterUsage(a.usage)).toMatchObject({ feature: "copilot", inputTokens: 1_600, outputTokens: 100, attempts: 2 });
  });

  it("strips a sentence carrying a number no tool returned, and keeps the rest", async () => {
    const { t } = transport([call("over_claims_by_partner"), text(`${ACT1} That is about 88% of all over-claims, near AED 70,000 in total.`)]);
    const a = await askCopilot("Which retailer over-claimed most this quarter?", { transport: t, world: w, ctx, sleep: noSleep });
    expect(a.text).toBe(ACT1);
    expect(a.strippedSentences).toBe(1);
    expect(a.stray).toEqual(["88", "70000"]);
  });

  it("refuses an answer whose every sentence carries an invented figure (ungrounded), with the tokens spent", async () => {
    const { t } = transport([call("over_claims_by_partner"), text("Palmgate over-claimed AED 71,500.")]);
    const err = await askCopilot("Which retailer over-claimed most?", { transport: t, world: w, ctx, sleep: noSleep }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CopilotError);
    expect((err as CopilotError).reason).toBe("ungrounded");
    expect((err as CopilotError).message).toMatch(/not in the tool results \(71500\)/);
    expect((err as CopilotError).spent.calls).toBe(2);
  });

  it("treats an empty candidate, a blocked prompt and endless tool calls as malformed or blocked", async () => {
    const empty = transport([{ status: 200, json: { candidates: [{ content: { parts: [] }, finishReason: "MAX_TOKENS" }], usageMetadata: usage } }]);
    await expect(askCopilot("x", { transport: empty.t, world: w, ctx, sleep: noSleep })).rejects.toMatchObject({ reason: "malformed", message: expect.stringMatching(/no answer \(MAX_TOKENS\)/) });
    const junk = transport([{ status: 200, json: "not json at all" }]);
    await expect(askCopilot("x", { transport: junk.t, world: w, ctx, sleep: noSleep })).rejects.toMatchObject({ reason: "malformed" });
    const blocked = transport([{ status: 200, json: { promptFeedback: { blockReason: "SAFETY" } } }]);
    await expect(askCopilot("x", { transport: blocked.t, world: w, ctx, sleep: noSleep })).rejects.toMatchObject({ reason: "blocked" });
    const loop = transport(Array.from({ length: MAX_TOOL_ROUNDS + 1 }, () => call("exception_queue")));
    await expect(askCopilot("x", { transport: loop.t, world: w, ctx, sleep: noSleep })).rejects.toMatchObject({ reason: "malformed", message: expect.stringMatching(/kept calling tools|more than/) });
  });

  it("answers an unknown tool with a refusal the model can read, and an HTTP failure keeps its reason", async () => {
    const { t, sent } = transport([call("delete_everything"), text("I can answer questions about over-claims, envelopes, the exception queue, promotions, claims, disputes, agents and mechanics.")]);
    const a = await askCopilot("Delete everything", { transport: t, world: w, ctx, sleep: noSleep });
    expect(a.results[0].ok).toBe(false);
    expect(JSON.stringify(sent[1])).toContain("There is no tool called delete_everything");
    const down = transport([{ status: 429, json: { error: { message: "quota" } } }]);
    await expect(askCopilot("x", { transport: down.t, world: w, ctx, sleep: noSleep })).rejects.toMatchObject({ reason: "http" });
  });

  it("sends the last two turns for follow-ups, and lets the answer reuse their figures", async () => {
    const prior = runTool("over_claims_by_partner", {}, w, ctx);
    const { t, sent } = transport([text("Souqline Cash & Carry is second, at AED 6,000.")]);
    const a = await askCopilot("And who is second?", { transport: t, world: w, ctx, history: [{ question: "Which retailer over-claimed most this quarter?", answer: ACT1, results: [prior] }] });
    expect(a.text).toBe("Souqline Cash & Carry is second, at AED 6,000.");
    expect((sent[0].contents as unknown[]).length).toBe(3);
  });
});

describe("the numeric guard", () => {
  const r = runTool("exception_queue", {}, w, ctx);
  it("allows figures, references and list numbering from the tool results", () => {
    expect(guardAnswer("1. DN-PG-2291-L4 holds AED 36,000.\n2. DN-PG-2291-L5 holds AED 22,800.", [r]).strippedSentences).toBe(0);
  });
  it("drops markdown emphasis and throws GroundingError when nothing is left", () => {
    expect(guardAnswer("**AED 58,800** is at risk.", [r]).text).toBe("AED 58,800 is at risk.");
    expect(() => guardAnswer("About AED 60,000 is at risk.", [r])).toThrow(GroundingError);
  });
  it("tells the model who is asking and what it must never do", () => {
    const p = systemPrompt({ ...ctx, role: "retail", scope: { partnerId: "rp-palmgate" } });
    expect(p).toContain("they see only the records of Palmgate Hypermarkets");
    expect(p).toContain("Never decide, recommend or promise to settle, approve, pay or write off money");
  });
});
