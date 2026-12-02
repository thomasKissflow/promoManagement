// npm run ai:check: calls every AI feature once through the /ai-proxy dev middleware (a Vite dev server started here, so
// the key stays server-side) on the seed world's own facts, and prints latency, tokens and the estimated cost. The final
// pass adds F1, G6, F2, the partner photo check and the voice update: a short clip of the story sentence spoken by macOS
// `say` (16 kHz mono WAV, the format the Capture screen's recorder sends), and the same sentence typed.
// Manual: it spends real tokens (a few US cents). Never prints the key.
// npm run agents:check (AI_CHECK_AGENTS=1): the same cases through the Kissflow Custom Agents instead (src/ai/agents.ts),
// via the dev proxy's /kf-proxy (the .env access keys stay server-side); only the features with an agent run. No Gemini.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "vite";
import { AI_MODEL, AI_PRICE_USD_PER_MTOK, type AiFeature } from "@/ai/config";
import { checkReading } from "@/ai/features";
import { proxyTransport, type AiPrompt } from "@/ai/gemini";
import { formatUsd } from "@/ai/meter";
import { runAi } from "@/ai/runtime";
import { AGENT_FEATURES, restAgentTransport, type AgentTransport, type UploadedFile } from "@/ai/agents";
import { voiceUpdatePrompt, type VoiceUpdate } from "@/ai/voice";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { decisionsView } from "@/screens/approver/decisions.logic";
import { claimRecordView } from "@/screens/claims/claimRecord.logic";
import { draftDispute } from "@/screens/claims/dispute.logic";
import { packView } from "@/screens/packs/claimPack.logic";
import {
  approvalBriefSpec, claimReaderSpec, disputeLetterSpec, forecastExplanationSpec, fundsRiskNoteSpec, guardianNoteSpec, matchExplanationSpec, packNarrativeSpec, partnerPhotoSpec, photoCheckSpec, photoExpect, plannerRationaleSpec, readingNote,
  reviewVerdictSpec, termsTranslationSpec
} from "@/screens/shared/aiFacts.logic";
import { voiceToUpdate } from "@/screens/field/capture.logic";
import { builderView } from "@/screens/trade/builder.logic";
import { termsDocument } from "@/screens/shared/terms.logic";
import { reviewView } from "@/screens/trade/reviews.logic";

const root = path.resolve(__dirname, "..");
const NOW = DEMO_DESIGN_NOW;
const w = buildSeedWorld();
const must = <T>(x: T | null | undefined, what: string): T => {
  if (x === null || x === undefined) throw new Error(`ai:check: no ${what} on the seed`);
  return x;
};
const b64 = (rel: string) => readFileSync(path.join(root, "public", rel)).toString("base64");

const claim = must(claimRecordView(w, "DN-PG-2291"), "claim DN-PG-2291");
const dispute = must(draftDispute(w, "DN-PG-2291", NOW, { name: "Mariam Saleh", title: "Claims Analyst" }), "dispute draft");
const review = must(reviewView(w, "PRM-2026-0142", NOW), "Summer Chill review");
const decision = must(decisionsView(w, "PRM-2027-0007", "ps-tariq", NOW).selected, "Ramadan decision");
const rec = must(w.nextCycleRecommendations.find((r) => r.createdPromotionId === "PRM-2027-0007"), "recommendation");
const shortName = (id: string) => w.mechanics.find((m) => m.id === id)?.shortName ?? id;
const expect = must(photoExpect("Palmgate Al Barsha", w.skus.filter((s) => s.brandId === "br-halden-chill"), "sku-hc-or15", 5), "photo expectation");
const builder = must(builderView(w, "PRM-2027-0007", NOW), "Ramadan builder view");
const proposal = must(builder.budget.proposal, "Guardian proposal");
const STORY = "Price tag is wrong, store manager will fix by 4 pm";
const VOICE_CTX = { storeName: "Palmgate Al Barsha", promotionName: "Ramadan Hydration 2027" };
/** The story sentence spoken by macOS `say`, as 16 kHz mono 16-bit WAV (what the recorder sends). */
function spokenStory(): { mimeType: string; base64: string; bytes: number } {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "pg-voice-")), "story.wav");
  execFileSync("say", ["-o", file, "--file-format=WAVE", "--data-format=LEI16@16000", STORY]);
  const buf = readFileSync(file);
  return { mimeType: "audio/wav", base64: buf.toString("base64"), bytes: buf.length };
}
const clip = spokenStory();
const showVoice = (v: unknown) => {
  const u = v as VoiceUpdate;
  const d = voiceToUpdate(u, "2027-03-04T10:20:00+04:00");
  return `heard "${u.transcript}" → issue ${u.issue ?? "none"}, fixBy ${u.fixBy ?? "none"}, note "${u.note}" → code: exception ${d.issue ?? "none"}, owner ${d.owner ?? "none"}, due ${d.dueAt ?? "none"}`;
};

const checks: Array<{ feature: AiFeature; label: string; prompt: AiPrompt<unknown>; show: (v: unknown) => string }> = [
  {
    feature: "claimReader", label: "Claim reader (DN-PG-2291 PDF, EN+AR)",
    prompt: claimReaderSpec({ mimeType: "application/pdf", base64: b64("samples/DN-PG-2291-illustrative.pdf"), name: "DN-PG-2291 (illustrative sample)" }) as AiPrompt<unknown>,
    show: (v) => readingNote(v as never, checkReading(v as never, claim.lines.map((l) => l.line)), claim.lines.length)
  },
  { feature: "matchExplainer", label: "Why line 4 did not match", prompt: matchExplanationSpec(must(claim.lines.find((l) => l.line.lineNo === 4), "line 4"), claim.claim.id).prompt(), show: (v) => (v as { text: string }).text },
  { feature: "disputeDrafter", label: "Dispute letter EN/AR", prompt: disputeLetterSpec(dispute, dispute.items, dispute.analyst, dispute.promotionName).prompt(), show: (v) => { const t = v as { text: string; textAr: string }; return `${t.text.slice(0, 160)} … | AR: ${t.textAr.slice(0, 80)}`; } },
  { feature: "packNarrative", label: "Claim pack narrative (CP-2026-014)", prompt: packNarrativeSpec(must(packView(w, "CP-2026-014", NOW), "pack CP-2026-014")).prompt(), show: (v) => (v as { text: string }).text },
  { feature: "reviewVerdict", label: "Review verdict (Summer Chill)", prompt: reviewVerdictSpec(review).prompt(), show: (v) => (v as { text: string }).text },
  {
    feature: "nextCycleRationale", label: "Next-cycle rationale per line",
    prompt: plannerRationaleSpec({ sourceName: review.promotion.name, draftName: "Ramadan Hydration 2027", mix: rec.proposedMix.map((m) => ({ name: shortName(m.mechanicId), plannedSpend: m.plannedSpend, reason: m.reason })) }).prompt(),
    show: (v) => (v as { text: string }).text
  },
  { feature: "approvalBrief", label: "Approval brief (Ramadan Hydration 2027)", prompt: approvalBriefSpec(decision.facts, decision.forecast, decision.brief).prompt() as AiPrompt<unknown>, show: (v) => JSON.stringify(v).slice(0, 240) },
  { feature: "termsTranslator", label: "Trade terms in Arabic", prompt: termsTranslationSpec(must(termsDocument(w, "PRM-2027-0007"), "terms")).prompt() as AiPrompt<unknown>, show: (v) => JSON.stringify(v).slice(0, 200) },
  { feature: "photoCheck", label: "Shelf photo check (Al Barsha PNG)", prompt: photoCheckSpec({ mimeType: "image/png", base64: b64("samples/shelf-al-barsha-illustrative.png") }, expect) as AiPrompt<unknown>, show: (v) => JSON.stringify(v) },
  // Final pass
  { feature: "forecastExplainer", label: "F1 · Why this forecast range", prompt: forecastExplanationSpec(builder.promotion.name, builder.forecast).prompt(), show: (v) => (v as { text: string }).text },
  {
    feature: "guardianNote", label: "G6 · Budget Guardian's explanation",
    prompt: guardianNoteSpec({ planName: builder.promotion.name, pctWithPlan: builder.budget.pct, reasons: builder.budget.guardian.reasons, maxLineCutShare: Number(builder.budget.guardian.policyApplied.maxLineCutShare ?? 0.6), proposal }).prompt(),
    show: (v) => (v as { text: string }).text
  },
  { feature: "fundsRiskNote", label: "F2 · Funds risk explanation", prompt: fundsRiskNoteSpec(decision.facts.risk, decision.facts.banner).prompt(), show: (v) => (v as { text: string }).text },
  {
    feature: "partnerPhotoCheck", label: "F6 · Partner photo check (PNG)",
    prompt: partnerPhotoSpec({ mimeType: "image/png", base64: b64("samples/shelf-al-barsha-illustrative.png") }, { storeName: "Palmgate Motor City", skuNames: expect.skuNames }) as AiPrompt<unknown>,
    show: (v) => JSON.stringify(v)
  },
  { feature: "voiceUpdate", label: `F12 · Voice update (say WAV, ${Math.round(clip.bytes / 1024)} KB)`, prompt: voiceUpdatePrompt({ audio: clip }, VOICE_CTX) as AiPrompt<unknown>, show: showVoice },
  { feature: "voiceUpdate", label: "F12 · Voice update (typed text)", prompt: voiceUpdatePrompt({ text: STORY }, VOICE_CTX) as AiPrompt<unknown>, show: showVoice }
];

const AGENTS = process.env.AI_CHECK_AGENTS === "1";
const server = await createServer({ configFile: path.join(root, "vite.config.ts"), server: { port: Number(process.env.AI_CHECK_PORT ?? 5198), strictPort: false }, logLevel: "error" });
await server.listen();
const origin = (server.resolvedUrls?.local[0] ?? "http://127.0.0.1:5198/").replace(/\/$/, "");
const base = `${origin}/ai-proxy`;
let agents: AgentTransport | null = null;
if (AGENTS) {
  const st = (await (await fetch(`${origin}/kf-proxy/__status`)).json()) as { appId?: string | null };
  if (typeof st.appId !== "string") throw new Error("agents:check: the dev proxy has no Kissflow keys in .env");
  const json = async (r: Response) => {
    const body = (await r.json().catch(() => null)) as unknown;
    if (!r.ok) throw new Error(`the dev proxy answered ${r.status}: ${JSON.stringify(body).slice(0, 200)}`);
    return body;
  };
  agents = restAgentTransport(
    "agents:check",
    st.appId,
    async (method, p, body) => json(await fetch(`${origin}/kf-proxy${p}`, { method, headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) })),
    async (doc) => (await json(await fetch(`${origin}/kf-proxy/__upload`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(doc) }))) as UploadedFile
  );
  console.log(`agents:check · the Kissflow Custom Agents on ${st.appId} through ${origin}/kf-proxy · no AI key used\n`);
} else {
  const status = (await (await fetch(`${base}/status`)).json()) as { key: string };
  console.log(`ai:check · ${AI_MODEL} through ${base} · key ${status.key} · $${AI_PRICE_USD_PER_MTOK.input}/$${AI_PRICE_USD_PER_MTOK.output} per 1M tokens in/out\n`);
}
const run = AGENTS ? checks.filter((c) => AGENT_FEATURES.has(c.feature)) : checks;
const store = memoryStore();
const rows: string[][] = [];
let total = { ms: 0, input: 0, output: 0, cost: 0, ok: 0 };
for (const c of run) {
  try {
    const r = await runAi(c.prompt, { transport: AGENTS ? null : proxyTransport(base), agents, store });
    total = { ms: total.ms + r.usage.latencyMs, input: total.input + r.usage.inputTokens, output: total.output + r.usage.outputTokens, cost: total.cost + r.usage.costUsd, ok: total.ok + 1 };
    rows.push([c.label, "ok", `${(r.usage.latencyMs / 1000).toFixed(1)} s`, String(r.usage.inputTokens), `${r.usage.outputTokens} (${r.usage.thoughtsTokens} thinking)`, formatUsd(r.usage.costUsd)]);
    console.log(`✓ ${c.label}\n  ${c.show(r.value).replace(/\n/g, " ⏎ ")}\n`);
  } catch (e) {
    const err = e as { reason?: string; message?: string };
    rows.push([c.label, `FAILED: ${err.reason ?? "error"}`, "—", "—", "—", "—"]);
    console.log(`✗ ${c.label}: ${err.message ?? String(e)}\n`);
  }
}
await server.close();
const head = ["Feature", "Result", "Latency", "Input tok", "Output tok", "Cost"];
const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
const line = (r: string[]) => r.map((x, i) => x.padEnd(widths[i])).join(" | ");
console.log(line(head));
console.log(widths.map((n) => "-".repeat(n)).join("-|-"));
for (const r of rows) console.log(line(r));
console.log(`\n${total.ok}/${run.length} ok · ${(total.ms / 1000).toFixed(1)} s total · ${total.input} input + ${total.output} output tokens · ${formatUsd(total.cost)} (estimated at list price)`);
process.exit(total.ok === run.length ? 0 : 1);
