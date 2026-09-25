// npm run ai:check: calls every Phase 7 AI feature once through the /ai-proxy dev middleware (a Vite dev server started
// here, so the key stays server-side) on the seed world's own facts, and prints latency, tokens and the estimated cost.
// Manual: it spends real tokens (a few US cents). Never prints the key.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createServer } from "vite";
import { AI_MODEL, AI_PRICE_USD_PER_MTOK, type AiFeature } from "@/ai/config";
import { checkReading } from "@/ai/features";
import { proxyTransport, type AiPrompt } from "@/ai/gemini";
import { formatUsd } from "@/ai/meter";
import { runAi } from "@/ai/runtime";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { decisionsView } from "@/screens/approver/decisions.logic";
import { claimRecordView } from "@/screens/claims/claimRecord.logic";
import { draftDispute } from "@/screens/claims/dispute.logic";
import { packView } from "@/screens/packs/claimPack.logic";
import {
  approvalBriefSpec, claimReaderSpec, disputeLetterSpec, matchExplanationSpec, packNarrativeSpec, photoCheckSpec, photoExpect, plannerRationaleSpec, readingNote, reviewVerdictSpec, termsTranslationSpec
} from "@/screens/shared/aiFacts.logic";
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
  { feature: "photoCheck", label: "Shelf photo check (Al Barsha PNG)", prompt: photoCheckSpec({ mimeType: "image/png", base64: b64("samples/shelf-al-barsha-illustrative.png") }, expect) as AiPrompt<unknown>, show: (v) => JSON.stringify(v) }
];

const server = await createServer({ configFile: path.join(root, "vite.config.ts"), server: { port: Number(process.env.AI_CHECK_PORT ?? 5198), strictPort: false }, logLevel: "error" });
await server.listen();
const base = `${(server.resolvedUrls?.local[0] ?? "http://127.0.0.1:5198/").replace(/\/$/, "")}/ai-proxy`;
const status = (await (await fetch(`${base}/status`)).json()) as { key: string };
console.log(`ai:check · ${AI_MODEL} through ${base} · key ${status.key} · $${AI_PRICE_USD_PER_MTOK.input}/$${AI_PRICE_USD_PER_MTOK.output} per 1M tokens in/out\n`);
const store = memoryStore();
const rows: string[][] = [];
let total = { ms: 0, input: 0, output: 0, cost: 0, ok: 0 };
for (const c of checks) {
  try {
    const r = await runAi(c.prompt, { transport: proxyTransport(base), store });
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
console.log(`\n${total.ok}/${checks.length} ok · ${(total.ms / 1000).toFixed(1)} s total · ${total.input} input + ${total.output} output tokens · ${formatUsd(total.cost)} (estimated at list price)`);
process.exit(total.ok === checks.length ? 0 : 1);
