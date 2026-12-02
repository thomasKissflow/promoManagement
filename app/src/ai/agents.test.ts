import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { AGENT_FEATURES, AGENTS, agentFileName, callAgent, claimReaderJson, parseExecution, photoJson, restAgentTransport, termsJson, uploadedFrom, type AgentTransport } from "./agents";
import { AI_FEATURES } from "./config";
import { aedFact, fact } from "./facts";
import { approvalBriefPrompt, claimReaderPrompt, displayCheckPrompt, photoCheckPrompt, termsTranslationPrompt, textPrompt } from "./features";
import type { Transport } from "./gemini";
import { readMeter } from "./meter";
import { NEEDS_KEY_REASON, runAi, unavailableReason } from "./runtime";

/** An agent transport that answers from a script and records what it was sent. */
function fakeAgents(script: { items?: Array<Record<string, unknown>>; statuses?: string[]; failUpload?: boolean; executeError?: string; error?: string }) {
  const sent: Array<{ agentId: string; input: Record<string, unknown> }> = [];
  const uploads: string[] = [];
  const statuses = [...(script.statuses ?? ["Running", "Completed"])];
  const t: AgentTransport = {
    label: "fake agents",
    async upload(doc) {
      if (script.failUpload === true) throw new Error("no upload");
      uploads.push(doc.name);
      return { Key: `k/${doc.name}`, FileName: doc.name, Size: 10 };
    },
    async execute(agentId, input) {
      if (script.executeError !== undefined) throw new Error(script.executeError);
      sent.push({ agentId, input });
      return { executionId: "acc::Ae1" };
    },
    async execution() {
      const status = (statuses.shift() ?? "Running") as "Running";
      return { status, items: status === ("Completed" as string) ? (script.items ?? []) : [], error: script.error ?? null };
    }
  };
  return { t, sent, uploads };
}
const fast = { sleep: async () => undefined };
const DOC = { mimeType: "application/pdf", base64: "JVBERi0=", name: "DN-PH-1.pdf" };
const FACTS = [aedFact("held", "held by the gate", 36_000), fact("stores", "stores", 14)];

describe("every agent feature carries an agent, and only those", () => {
  it("lists real features; copilot and voice stay on Gemini", () => {
    const keys = new Set(AI_FEATURES.map((f) => f.key));
    for (const f of AGENT_FEATURES) expect(keys.has(f)).toBe(true);
    expect(AGENT_FEATURES.has("copilot")).toBe(false);
    expect(AGENT_FEATURES.has("voiceUpdate")).toBe(false);
  });
  it("text tasks go to the explainer, the dispute letter to its drafter", () => {
    const ex = textPrompt({ feature: "fundsRiskNote", task: "Explain the score.", facts: FACTS, findings: ["Overdue weighs most."], maxWords: 45 });
    expect(ex.agent?.agent).toBe("explainer");
    expect(ex.agent?.inputs).toMatchObject({ kind: "funds_risk_note", task: "Explain the score.", max_words: 45 });
    expect(String(ex.agent?.inputs.facts)).toContain("{held} = AED 36,000");
    const dl = textPrompt({ feature: "disputeDrafter", task: "Draft.", facts: FACTS, bilingual: true, maxWords: 220 });
    expect(dl.agent?.agent).toBe("disputeLetter");
    expect(dl.agent?.toJson({ letter_en: "E", letter_ar: "A" })).toEqual({ en: "E", ar: "A" });
  });
  it("brief, terms, claim and photo prompts name their agents", () => {
    expect(approvalBriefPrompt({ facts: FACTS, findings: [], verdict: "hold", hasForecast: false }).agent?.inputs).toMatchObject({ verdict: "Hold", has_forecast: false });
    expect(termsTranslationPrompt([{ key: "a", title: "T", text: null, items: [] }], "Palmgate").agent?.agent).toBe("termsTranslator");
    const claim = claimReaderPrompt(DOC);
    expect(claim.agent?.file?.input).toBe("document");
    const e = { storeName: "Store 14", skuNames: ["Halden Cola 330ml", "Halden Lime 330ml"], tagSkuName: "Halden Cola 330ml", promoPrice: 2.5, regularPrice: 3 };
    expect(photoCheckPrompt({ mimeType: "image/jpeg", base64: "x" }, e).agent?.inputs).toMatchObject({ sku_names: "Halden Cola 330ml\nHalden Lime 330ml", check_price: true });
    expect(displayCheckPrompt({ mimeType: "image/png", base64: "x" }, e).agent?.file?.doc.name).toBe("shelf-photo.png");
  });
});

describe("agent answers map to the shapes the features already check", () => {
  it("claim reader: JSON lines, a missing total stays missing", () => {
    const item = { doc_number: "DN-1", retailer: "Palmgate", languages: "en, ar", document_total: 450, total_found: true, note: "Clear.", lines_json: '[{"line_no":1,"retailer_ref":"R1","description":"Gondola","quantity":null,"amount":450,"confidence":0.9}]' };
    expect(claimReaderJson(item)).toEqual({ documentNumber: "DN-1", retailer: "Palmgate", languages: ["en", "ar"], documentTotal: 450, lines: [{ lineNo: 1, retailerRef: "R1", description: "Gondola", quantity: null, amount: 450, confidence: 0.9 }], note: "Clear." });
    expect((claimReaderJson({ ...item, total_found: false, document_total: 0 }) as { documentTotal: unknown }).documentTotal).toBeNull();
    expect(() => claimReaderJson({ ...item, lines_json: "not json" })).toThrow(/not valid JSON/);
  });
  it("photo: lines to a list, a price only when found", () => {
    const item = { display_present: true, skus_seen: "A\nB\n", price_tag_found: false, price_tag_read: 0, confidence: 0.8, note: "A gondola end." };
    expect(photoJson(item, true)).toEqual({ displayPresent: true, skusSeen: ["A", "B"], priceTagRead: null, confidence: 0.8, note: "A gondola end." });
    expect(photoJson({ ...item, price_tag_found: true, price_tag_read: 2.5 }, true)).toMatchObject({ priceTagRead: 2.5 });
    expect(photoJson(item, false)).not.toHaveProperty("priceTagRead");
  });
  it("terms: fenced JSON is accepted", () => {
    expect(termsJson({ clauses_ar_json: '```json\n[{"key":"a"}]\n```' })).toEqual({ clauses: [{ key: "a" }] });
  });
  it("execution and upload replies", () => {
    expect(parseExecution({ Status: "Completed", Output: { items: [{ a: 1 }] } })).toEqual({ status: "Completed", items: [{ a: 1 }], error: null });
    expect(parseExecution({ Status: "Failed", Error: "bad file" }).error).toBe("bad file");
    expect(parseExecution({ Status: "Failed", Error: { Code: "KISSFLOW_ERROR_20417", Details: { InputKey: "document" } } }).error).toBe("KISSFLOW_ERROR_20417, input document");
    expect(agentFileName({ mimeType: "application/pdf", base64: "", name: "DN-PG-2291 (illustrative sample)" })).toBe("DN-PG-2291_illustrative_sample.pdf");
    expect(agentFileName({ mimeType: "image/jpeg", base64: "", name: "photo.JPG" })).toBe("photo.jpg");
    expect(uploadedFrom({ key: "k1", name: "f.pdf", size: 9 }, DOC)).toEqual({ Key: "k1", FileName: "f.pdf", Size: 9 });
    expect(() => uploadedFrom({}, DOC)).toThrow(/no file key/);
  });
});

describe("callAgent: one run, waited for, checked by the feature's own parse", () => {
  it("uploads the file, runs once and parses the reading", async () => {
    const lines = '[{"line_no":1,"retailer_ref":"R1","description":"Gondola","quantity":4,"amount":450,"confidence":0.9}]';
    const a = fakeAgents({ statuses: ["NotStarted", "Running", "Completed"], items: [{ doc_number: "DN-1", retailer: "Palmgate", languages: "en", document_total: 450, total_found: true, note: "Clear.", lines_json: lines }] });
    const r = await callAgent(claimReaderPrompt(DOC), a.t, fast);
    expect(a.uploads).toEqual(["DN-PH-1.pdf"]);
    expect(a.sent).toEqual([{ agentId: AGENTS.claimReader.id, input: { document: { Key: "k/DN-PH-1.pdf", FileName: "DN-PH-1.pdf", Size: 10 } } }]);
    expect(r.value.documentTotal).toBe(450);
    expect(r.usage).toMatchObject({ model: "Kissflow agent · Claim Document Reader", costUsd: 0, inputTokens: 0 });
  });
  it("keeps the grounding check: a typed figure is refused", async () => {
    const a = fakeAgents({ items: [{ text: "The gate holds 99 stores." }] });
    await expect(callAgent(textPrompt({ feature: "guardianNote", task: "Explain.", facts: FACTS }), a.t, fast)).rejects.toMatchObject({ reason: "ungrounded" });
  });
  it("a failed run, a refused run, a failed upload and a timeout each say why", async () => {
    const p = textPrompt({ feature: "guardianNote", task: "Explain.", facts: FACTS });
    await expect(callAgent(p, fakeAgents({ statuses: ["Failed"], error: "boom" }).t, fast)).rejects.toMatchObject({ reason: "http", message: expect.stringContaining("boom") });
    await expect(callAgent(p, fakeAgents({ executeError: "Invalid input" }).t, fast)).rejects.toMatchObject({ reason: "http" });
    await expect(callAgent(claimReaderPrompt(DOC), fakeAgents({ failUpload: true }).t, fast)).rejects.toMatchObject({ reason: "network" });
    let t = 0;
    await expect(callAgent(p, fakeAgents({ statuses: [] }).t, { sleep: async () => void (t += 60_000), now: () => t, timeoutMs: 120_000 })).rejects.toMatchObject({ reason: "timeout" });
  });
});

describe("runAi routes to the agents when they are reachable", () => {
  const geminiNever: Transport = async () => {
    throw new Error("Gemini must not be called");
  };
  it("uses the agent, meters the call at no cost", async () => {
    const store = memoryStore();
    const a = fakeAgents({ items: [{ text: "The gate holds {held}." }] });
    const r = await runAi(textPrompt({ feature: "guardianNote", task: "Explain.", facts: FACTS }), { transport: geminiNever, agents: a.t, store, sleep: fast.sleep });
    expect(r.value.text).toBe("The gate holds AED 36,000.");
    expect(readMeter(store)[0]).toMatchObject({ feature: "guardianNote", costUsd: 0 });
  });
  it("with no key and no agents, refuses with no_key", async () => {
    await expect(runAi(textPrompt({ feature: "guardianNote", task: "Explain.", facts: FACTS }), { transport: null, agents: null, store: memoryStore() })).rejects.toMatchObject({ reason: "no_key" });
  });
  it("an agent feature needs no key once agents are reachable; others still do", () => {
    const st = { mode: "none" as const, key: "missing" as const, model: "m", agents: "Kissflow agents (SDK)" };
    expect(unavailableReason(st, true, true)).toBeNull();
    expect(unavailableReason(st, false, true)).toBe("switched off in AI settings");
    expect(unavailableReason(st, true, false)).toBe(NEEDS_KEY_REASON);
  });
  it("the REST transport calls the app's agent paths", async () => {
    const calls: string[] = [];
    const t = restAgentTransport("t", "App_A00", async (m, path, body) => {
      calls.push(`${m} ${path} ${JSON.stringify(body ?? null)}`);
      return m === "POST" ? { ExecutionId: "acc::Ae9", Status: "NotStarted" } : { Status: "Running" };
    }, async () => ({ Key: "k", FileName: "f", Size: 1 }));
    expect(await t.execute("AgX", { a: 1 })).toEqual({ executionId: "acc::Ae9" });
    await t.execution("AgX", "acc::Ae9");
    expect(calls).toEqual(['POST /application/2/{acc}/App_A00/sdk/agent/AgX/execute {"InputData":{"a":1}}', "GET /application/2/{acc}/App_A00/sdk/agent/AgX/execution/acc%3A%3AAe9 null"]);
  });
});

describe("a key pasted by an admin", () => {
  it("is saved trimmed, read back, and removed when empty", async () => {
    const { readPastedKey, writePastedKey } = await import("./runtime");
    const store = memoryStore();
    expect(readPastedKey(store)).toBe("");
    writePastedKey("  k-123  ", store);
    expect(readPastedKey(store)).toBe("k-123");
    writePastedKey("", store);
    expect(readPastedKey(store)).toBe("");
  });
});
