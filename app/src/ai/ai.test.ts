import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { bundledKey } from "./bundleKey";
import { AI_MODEL, costUsd } from "./config";
import { aedFact, assertGrounded, fact, factsKey, fillTokens, GroundingError, numbersIn } from "./facts";
import { approvalBriefPrompt, checkReading, claimReaderPrompt, photoCheckPrompt, priceReading, termsTranslationPrompt, textPrompt, type PhotoExpect } from "./features";
import { AiError, answerJson, callGemini, requestBody, type Transport } from "./gemini";
import { callsInLastDay, meterSummary, readMeter, recordCall } from "./meter";
import { NEEDS_KEY_REASON, readSwitches, runAi, unavailableReason, writeSwitch } from "./runtime";

/** A transport that answers from a queue and records what it was sent. */
function mockTransport(answers: Array<{ status: number; json: unknown } | Error>) {
  const sent: Array<{ path: string; body: unknown }> = [];
  const t: Transport = async (path, body) => {
    sent.push({ path, body });
    const a = answers.shift();
    if (a === undefined) throw new Error("no more answers");
    if (a instanceof Error) throw a;
    return a;
  };
  return { t, sent };
}
const answer = (json: unknown, usage = { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 10 }) => ({
  status: 200,
  json: { candidates: [{ content: { parts: [{ text: typeof json === "string" ? json : JSON.stringify(json) }] }, finishReason: "STOP" }], usageMetadata: usage, modelVersion: AI_MODEL }
});
const noSleep = async () => undefined;

const FACTS = [aedFact("held", "held by the gate", 36_000), fact("verified", "stores with a photo", 11), fact("required", "stores", 14), fact("ref", "reference", "PG-DS-7813")];

describe("facts: code inserts every figure", () => {
  it("fills tokens with the facts' values, Arabic values inside Arabic text", () => {
    expect(fillTokens("The gate holds {held} for {required} stores.", FACTS)).toBe("The gate holds AED 36,000 for 14 stores.");
    expect(fillTokens("يحتجز {held}", FACTS, "ar")).toBe("يحتجز 36,000 درهم");
  });
  it("refuses a token that names no fact", () => {
    expect(() => fillTokens("{invented}", FACTS)).toThrow(GroundingError);
  });
  it("normalises numbers, Arabic-Indic digits and thousands separators included", () => {
    expect(numbersIn("AED 36,000 and ١٤ stores, 2,357.14 and 1.5L")).toEqual(["36000", "14", "2357.14", "1.5"]);
  });
  it("accepts numbers that come from the facts and list numbering; refuses any other", () => {
    expect(() => assertGrounded("1. Line PG-DS-7813: 11 of 14 stores, AED 36,000.", FACTS)).not.toThrow();
    expect(() => assertGrounded("The gate holds AED 37,000.", FACTS)).toThrow(/not in the computed facts \(37000\)/);
  });
  it("keys facts stably", () => {
    expect(factsKey(["a", FACTS])).toBe(factsKey(["a", FACTS]));
    expect(factsKey(["a", FACTS])).not.toBe(factsKey(["b", FACTS]));
  });
});

describe("gemini client", () => {
  const p = textPrompt({ feature: "matchExplainer", task: "Explain.", facts: FACTS });
  it("posts generateContent with JSON output and low thinking, and meters tokens (thinking billed as output)", async () => {
    const { t, sent } = mockTransport([answer({ en: "The gate holds {held}: {verified} of {required} stores have a photo." })]);
    const r = await callGemini(p, { transport: t, sleep: noSleep });
    expect(sent[0].path).toBe(`models/${AI_MODEL}:generateContent`);
    expect(sent[0].body).toMatchObject({ generationConfig: { responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } } });
    expect(r.value).toEqual({ text: "The gate holds AED 36,000: 11 of 14 stores have a photo.", textAr: null });
    expect(r.usage).toMatchObject({ inputTokens: 100, outputTokens: 50, thoughtsTokens: 10, attempts: 1, costUsd: costUsd(100, 50) });
  });
  it("never puts a key in the body or the path", () => {
    expect(JSON.stringify(requestBody(p))).not.toMatch(/key/i);
  });
  it("retries once on a 5xx, then succeeds", async () => {
    const { t, sent } = mockTransport([{ status: 503, json: { error: { message: "overloaded" } } }, answer({ en: "Holds {held}." })]);
    const r = await callGemini(p, { transport: t, sleep: noSleep });
    expect(sent).toHaveLength(2);
    expect(r.usage.attempts).toBe(2);
  });
  it("gives up after the one retry", async () => {
    const { t } = mockTransport([{ status: 500, json: null }, { status: 502, json: null }]);
    await expect(callGemini(p, { transport: t, sleep: noSleep })).rejects.toMatchObject({ reason: "http" });
  });
  it("does not retry a 4xx; a refused key reads as no_key", async () => {
    const { t, sent } = mockTransport([{ status: 403, json: { error: { message: "denied" } } }]);
    await expect(callGemini(p, { transport: t, sleep: noSleep })).rejects.toMatchObject({ reason: "no_key" });
    expect(sent).toHaveLength(1);
  });
  it("falls back on malformed JSON, keeping the usage for the meter", async () => {
    const { t } = mockTransport([answer("{not json")]);
    const e = await callGemini(p, { transport: t, sleep: noSleep }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiError);
    expect(e).toMatchObject({ reason: "malformed", usage: { inputTokens: 100 } });
  });
  it("refuses an answer with a number the facts do not hold (ungrounded)", async () => {
    const { t } = mockTransport([answer({ en: "The gate holds AED 40,000." })]);
    await expect(callGemini(p, { transport: t, sleep: noSleep })).rejects.toMatchObject({ reason: "ungrounded" });
  });
  it("refuses an answer missing its text", async () => {
    const { t } = mockTransport([answer({ other: "x" })]);
    await expect(callGemini(p, { transport: t, sleep: noSleep })).rejects.toMatchObject({ reason: "malformed" });
  });
  it("reads fenced JSON and skips thought parts", () => {
    expect(answerJson({ candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { text: '```json\n{"en":"x"}\n```' }] } }] })).toEqual({ en: "x" });
  });
  it("times out an attempt", async () => {
    const hang: Transport = (_p, _b, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
    await expect(callGemini({ ...p, timeoutMs: 5 }, { transport: hang, sleep: noSleep })).rejects.toMatchObject({ reason: "timeout" });
  });
});

describe("features: parsers", () => {
  it("bilingual text needs both languages, each grounded", () => {
    const p = textPrompt({ feature: "disputeDrafter", task: "Letter.", facts: FACTS, bilingual: true });
    expect(p.parse({ en: "We dispute {held}.", ar: "نعترض على {held}." })).toEqual({ text: "We dispute AED 36,000.", textAr: "نعترض على 36,000 درهم." });
    expect(() => p.parse({ en: "We dispute {held}." })).toThrow(AiError);
  });
  it("the approval brief must start with the rules verdict", () => {
    const p = approvalBriefPrompt({ facts: FACTS, findings: [], verdict: "approve_with_note", hasForecast: false });
    const base = { what: "w", why: "w", cost: "c", forecast: "none", risks: "r" };
    expect(p.parse({ ...base, recommendation: "Approve with note: record the move." }).recommendation).toMatch(/^Approve with note/);
    expect(() => p.parse({ ...base, recommendation: "Hold until the envelope is clear." })).toThrow(/rules verdict/);
    const plain = approvalBriefPrompt({ facts: FACTS, findings: [], verdict: "approve", hasForecast: false });
    expect(() => plain.parse({ ...base, recommendation: "Approve with note." })).toThrow(/rules verdict/);
  });
  it("the claim reader reads the header and lines; code checks totals and the stored claim", () => {
    const p = claimReaderPrompt({ mimeType: "application/pdf", base64: "AA==", name: "DN" });
    expect(p.parts[0]).toEqual({ inlineData: { mimeType: "application/pdf", data: "AA==" } });
    const r = p.parse({ documentNumber: "DN-PG-2291", retailer: "Palmgate", languages: ["en", "ar", "fr"], documentTotal: "468,200", lines: [{ lineNo: 1, retailerRef: "PG-PO-7810", description: "x", quantity: 14200, amount: 99400, confidence: 1.4 }, { lineNo: 2, retailerRef: "PG X", description: "y", amount: 368800, confidence: 0.9 }], note: "Bilingual." });
    expect(r).toMatchObject({ documentTotal: 468_200, languages: ["en", "ar"], lines: [{ confidence: 1 }, { quantity: null }] });
    const c = checkReading(r, [{ lineNo: 1, retailerRef: "PG-PO-7810", claimedAmount: 99_400 }, { lineNo: 2, retailerRef: "PG-PO-7811", claimedAmount: 78_000 }]);
    expect(c).toMatchObject({ linesTotal: 468_200, totalsAgree: true, agreeing: 1, extra: 1 });
    expect(() => p.parse({ documentTotal: 1, lines: [] })).toThrow(/no lines/);
  });
  it("the photo check keeps only listed SKUs and no numbers in the note; code reads the tag", () => {
    const e: PhotoExpect = { storeName: "Al Barsha", skuNames: ["A 1.5L", "B 1L"], tagSkuName: "A 1.5L", promoPrice: 6.97, regularPrice: 7.8 };
    const p = photoCheckPrompt({ mimeType: "image/png", base64: "AA==" }, e);
    const o = p.parse({ displayPresent: true, skusSeen: ["A 1.5L", "Z 2L", "A 1.5L"], priceTagRead: 7.8, confidence: 0.9, note: "Tag shows 7.80." });
    expect(o).toEqual({ displayPresent: true, skusSeen: ["A 1.5L"], priceTagRead: 7.8, confidence: 0.9, note: "" });
    expect(priceReading(o, e)).toBe("old");
    expect(priceReading({ ...o, priceTagRead: 6.97 }, e)).toBe("promo");
    expect(priceReading({ ...o, priceTagRead: null }, e)).toBe("unreadable");
    expect(() => p.parse({ skusSeen: [] })).toThrow(/display/);
  });
  it("the terms translation keeps every clause and item, and no new numbers", () => {
    const clauses = [{ key: "parties", title: "Parties", text: "Between A and B for AED 610,000.", items: [] }, { key: "stores", title: "Stores", text: null, items: ["Al Barsha", "Mirdif"] }];
    const p = termsTranslationPrompt(clauses, "Palmgate");
    const ok = { clauses: [{ key: "parties", title: "الأطراف", text: "بين A و B مقابل AED 610,000.", items: [] }, { key: "stores", title: "الفروع", text: null, items: ["Al Barsha", "Mirdif"] }] };
    expect(p.parse(ok)).toHaveLength(2);
    expect(() => p.parse({ clauses: [ok.clauses[0]] })).toThrow(/missing the stores clause/);
    expect(() => p.parse({ clauses: [{ ...ok.clauses[0], text: "مقابل AED 620,000" }, ok.clauses[1]] })).toThrow(GroundingError);
  });
});

describe("meter, switches and the cap", () => {
  it("records calls and sums tokens and cost by feature", () => {
    const store = memoryStore();
    recordCall(store, "reviewVerdict", 1_000, { feature: "reviewVerdict", model: AI_MODEL, inputTokens: 1_000, outputTokens: 200, thoughtsTokens: 0, latencyMs: 2_000, costUsd: costUsd(1_000, 200), attempts: 1 }, null);
    recordCall(store, "reviewVerdict", 2_000, undefined, "malformed");
    const { rows, total } = meterSummary(readMeter(store));
    expect(rows.find((r) => r.feature === "reviewVerdict")).toMatchObject({ calls: 2, failed: 1, inputTokens: 1_000, avgLatencyMs: 2_000 });
    expect(total.costUsd).toBeCloseTo(0.00075 + 0.00075, 8);
    expect(callsInLastDay(readMeter(store), 2_000)).toBe(2);
  });
  it("switches default to on and persist", () => {
    const store = memoryStore();
    expect(readSwitches(store).photoCheck).toBe(true);
    writeSwitch(store, "photoCheck", false);
    expect(readSwitches(store).photoCheck).toBe(false);
  });
  it("says why AI is not used", () => {
    expect(unavailableReason({ mode: "none", key: "missing", model: AI_MODEL }, true)).toBe(NEEDS_KEY_REASON);
    expect(unavailableReason({ mode: "proxy", key: "stubbed", model: AI_MODEL }, true)).toMatch(/stubbed/);
    expect(unavailableReason({ mode: "proxy", key: "present", model: AI_MODEL }, false)).toBe("switched off in AI settings");
    expect(unavailableReason({ mode: "proxy", key: "present", model: AI_MODEL }, true)).toBeNull();
  });
  it("refuses past the daily cap without calling the model, and meters failures", async () => {
    const store = memoryStore();
    const { t, sent } = mockTransport([{ status: 200, json: { candidates: [] } }]);
    const p = textPrompt({ feature: "reviewVerdict", task: "x", facts: [] });
    await expect(runAi(p, { transport: t, store, now: () => 10, cap: 1 })).rejects.toMatchObject({ reason: "malformed" });
    await expect(runAi(p, { transport: t, store, now: () => 20, cap: 1 })).rejects.toMatchObject({ reason: "cap" });
    expect(sent).toHaveLength(1);
    expect(readMeter(store)).toHaveLength(1);
  });
});

describe("the key in the bundle (D21)", () => {
  it("is empty unless a build sets BUNDLE_AI_KEY=1", () => {
    expect(bundledKey({ GEMINI_API_KEY: "k" }, "build")).toBe("");
    expect(bundledKey({ BUNDLE_AI_KEY: "1", GEMINI_API_KEY: "k" }, "serve")).toBe("");
    expect(bundledKey({ BUNDLE_AI_KEY: "true", GEMINI_API_KEY: "k" }, "build")).toBe("");
    expect(bundledKey({ BUNDLE_AI_KEY: "1", GEMINI_API_KEY: " k " }, "build")).toBe("k");
  });
});
