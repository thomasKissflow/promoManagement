// F12 · voice update: the prompt, the parser and the numeric guard, over a mocked transport (never Gemini).
import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { parseUpdate, voiceToUpdate } from "@/screens/field/capture.logic";
import { AI_MODEL } from "./config";
import { GroundingError } from "./facts";
import { AiError, callGemini, requestBody, type Transport } from "./gemini";
import { readMeter } from "./meter";
import { runAi } from "./runtime";
import { encodeWav16, readVoiceAnswer, timesSaid, voiceUpdatePrompt, type VoiceUpdate } from "./voice";

const STORY = "Price tag is wrong, store manager will fix by 4 pm";
const ASOF = "2027-03-04T10:20:00+04:00";
const CTX = { storeName: "Palmgate Al Barsha", promotionName: "Ramadan Hydration 2027" };
const AUDIO = { mimeType: "audio/wav", base64: "UklGRiQAAABXQVZF" };

function mockTransport(answers: Array<{ status: number; json: unknown }>) {
  const sent: Array<{ path: string; body: unknown }> = [];
  const t: Transport = async (path, body) => {
    sent.push({ path, body });
    const a = answers.shift();
    if (a === undefined) throw new Error("no more answers");
    return a;
  };
  return { t, sent };
}
const answer = (json: unknown) => ({
  status: 200,
  json: { candidates: [{ content: { parts: [{ text: typeof json === "string" ? json : JSON.stringify(json) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 420, candidatesTokenCount: 60, thoughtsTokenCount: 30 }, modelVersion: AI_MODEL }
});
const noSleep = async () => undefined;
const heard: VoiceUpdate = { transcript: STORY, issue: "price", note: "The shelf tag shows the wrong price; the store manager will fix it by 4 pm.", fixBy: "16:00" };

describe("voice update · prompt", () => {
  it("sends the recorded clip inline beside the instructions, asks for JSON and names the visit", () => {
    const p = voiceUpdatePrompt({ audio: AUDIO }, CTX);
    expect(p.feature).toBe("voiceUpdate");
    expect(p.parts[0]).toEqual({ inlineData: { mimeType: "audio/wav", data: AUDIO.base64 } });
    expect(p.parts[1]).toMatchObject({ text: expect.stringContaining("Palmgate Al Barsha") });
    expect(p.schema).toMatchObject({ properties: { issue: { enum: ["price", "display", "sku", "other"], nullable: true }, fixBy: { nullable: true } }, required: ["transcript", "issue", "note", "fixBy"] });
    const body = requestBody(p) as { generationConfig: { responseMimeType: string } };
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(JSON.stringify(body)).not.toMatch(/key/i);
  });
  it("sends typed text as text only (text in, JSON out)", () => {
    const p = voiceUpdatePrompt({ text: STORY }, CTX);
    expect(p.parts).toHaveLength(1);
    expect(p.parts[0]).toMatchObject({ text: expect.stringContaining(STORY) });
  });
});

describe("voice update · the story sentence", () => {
  it("parses to a price issue fixed by 16:00, and code turns it into today's exception for the store manager", async () => {
    const { t, sent } = mockTransport([answer(heard)]);
    const r = await callGemini(voiceUpdatePrompt({ audio: AUDIO }, CTX), { transport: t, sleep: noSleep });
    expect(sent[0].path).toBe(`models/${AI_MODEL}:generateContent`);
    expect(r.value).toEqual(heard);
    expect(r.usage).toMatchObject({ inputTokens: 420, outputTokens: 90 });
    expect(voiceToUpdate(r.value, ASOF)).toEqual({ issue: "price", owner: "store manager", dueAt: "2027-03-04T16:00:00+04:00" });
  });
  it("reads the same structure from typed text, keeping the typed words as the transcript", async () => {
    const { t } = mockTransport([answer({ ...heard, transcript: "price tag wrong (model's copy)" })]);
    const r = await callGemini(voiceUpdatePrompt({ text: STORY }, CTX), { transport: t, sleep: noSleep });
    expect(r.value.transcript).toBe(STORY);
    expect(r.value.fixBy).toBe("16:00");
  });
  it("agrees with the rules' reading of the same sentence (the fallback when the model is not used)", () => {
    expect(parseUpdate(STORY, ASOF)).toEqual(voiceToUpdate(heard, ASOF));
  });
  it("maps sku to the SKU check and raises no exception for other or no issue", () => {
    expect(voiceToUpdate({ ...heard, issue: "sku" }, ASOF).issue).toBe("skus");
    expect(voiceToUpdate({ ...heard, issue: "other" }, ASOF)).toEqual({ issue: null, owner: null, dueAt: null });
    expect(voiceToUpdate({ ...heard, issue: null, fixBy: null }, ASOF)).toEqual({ issue: null, owner: null, dueAt: null });
  });
});

describe("voice update · the guard and the fallbacks", () => {
  it("falls back on malformed JSON, with the usage kept for the meter", async () => {
    const store = memoryStore();
    const { t } = mockTransport([answer("Price tag is wrong {not json")]);
    await expect(runAi(voiceUpdatePrompt({ audio: AUDIO }, CTX), { transport: t, store })).rejects.toMatchObject({ reason: "malformed" });
    expect(readMeter(store)).toMatchObject([{ feature: "voiceUpdate", ok: false, failure: "malformed", inputTokens: 420 }]);
  });
  it("refuses a fix-by time the words do not say, and a figure the words do not carry", async () => {
    const { t } = mockTransport([answer({ ...heard, fixBy: "17:00" })]);
    await expect(callGemini(voiceUpdatePrompt({ audio: AUDIO }, CTX), { transport: t, sleep: noSleep })).rejects.toMatchObject({ reason: "ungrounded" });
    expect(() => readVoiceAnswer({ ...heard, note: "Fix 3 tags by 4 pm." }, null)).toThrow(GroundingError);
  });
  it("refuses an answer with no words, no note or a time not in HH:MM", () => {
    expect(() => readVoiceAnswer({ ...heard, transcript: " " }, null)).toThrow(AiError);
    expect(() => readVoiceAnswer({ ...heard, note: "" }, null)).toThrow(/no note/);
    expect(() => readVoiceAnswer({ ...heard, fixBy: "4 pm" }, null)).toThrow(/not HH:MM/);
  });
  it("reads an unknown issue as other and a blank time as none", () => {
    expect(readVoiceAnswer({ ...heard, issue: "stock", fixBy: "" }, null)).toMatchObject({ issue: "other", fixBy: null });
  });
});

describe("voice update · clock times the words say", () => {
  it("reads 4 pm, 16:00, 4:30 p.m., noon, and 'by four' as either half of the day", () => {
    expect(timesSaid("fix by 4 pm")).toEqual([960]);
    expect(timesSaid("by 16:00")).toContain(960);
    expect(timesSaid("by 4:30 p.m.")).toEqual([990]);
    expect(timesSaid("before noon")).toEqual([720]);
    expect(timesSaid("by four")).toEqual(expect.arrayContaining([240, 960]));
    expect(timesSaid("price tag is wrong")).toEqual([]);
  });
});

describe("voice update · the recorder's WAV", () => {
  it("writes a 16-bit mono RIFF header and clamps the samples", () => {
    const b = encodeWav16(new Float32Array([0, 1, -1, 2]), 16_000);
    const v = new DataView(b.buffer);
    expect(String.fromCharCode(...b.subarray(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...b.subarray(8, 12))).toBe("WAVE");
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16_000);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([0, 32767, -32768, 32767]);
  });
});
