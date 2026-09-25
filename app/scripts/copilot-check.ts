// npm run copilot:check: asks the Phase 10 copilot three questions through the /ai-proxy dev middleware (a Vite dev
// server started here, so the key stays server-side) on the seed world, and prints each answer, the tools the model
// called, latency, tokens and the estimated cost. Manual: it spends real tokens (well under a US cent). Never prints the key.
import path from "node:path";
import { createServer } from "vite";
import { AI_MODEL, AI_PRICE_USD_PER_MTOK } from "@/ai/config";
import { proxyTransport } from "@/ai/gemini";
import { formatUsd } from "@/ai/meter";
import type { RoleKey } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { askCopilot, CopilotError } from "@/screens/copilot/loop";
import type { ToolContext } from "@/screens/copilot/tools";

const root = path.resolve(__dirname, "..");
const w = buildSeedWorld();
const ctx = (role: RoleKey): ToolContext => ({ role, asOf: DEMO_DESIGN_NOW, realAsOf: DEMO_DESIGN_NOW, scope: {} });
const questions: Array<{ role: RoleKey; q: string }> = [
  { role: "executive", q: "Which retailer over-claimed most this quarter?" },
  { role: "claims", q: "What is in the exception queue, and what is at risk?" },
  { role: "trade", q: "How did Summer Chill perform?" }
];

const server = await createServer({ configFile: path.join(root, "vite.config.ts"), server: { port: Number(process.env.AI_CHECK_PORT ?? 5198), strictPort: false }, logLevel: "error" });
await server.listen();
const base = `${(server.resolvedUrls?.local[0] ?? "http://127.0.0.1:5198/").replace(/\/$/, "")}/ai-proxy`;
const status = (await (await fetch(`${base}/status`)).json()) as { key: string };
console.log(`copilot:check · ${AI_MODEL} through ${base} · key ${status.key} · $${AI_PRICE_USD_PER_MTOK.input}/$${AI_PRICE_USD_PER_MTOK.output} per 1M tokens in/out\n`);
const rows: string[][] = [];
let total = { ms: 0, input: 0, output: 0, cost: 0, ok: 0 };
for (const { role, q } of questions) {
  try {
    const a = await askCopilot(q, { transport: proxyTransport(base), world: w, ctx: ctx(role) });
    const u = a.usage;
    total = { ms: total.ms + u.latencyMs, input: total.input + u.inputTokens, output: total.output + u.outputTokens, cost: total.cost + u.costUsd, ok: total.ok + 1 };
    rows.push([`${role}: ${q}`, `ok (${a.results.map((r) => r.tool).join(", ") || "no tool"})`, `${(u.latencyMs / 1000).toFixed(1)} s`, String(u.calls), String(u.inputTokens), String(u.outputTokens), formatUsd(u.costUsd)]);
    console.log(`✓ ${role} · ${q}\n  tools: ${a.results.map((r) => `${r.tool}(${JSON.stringify(r.args)})`).join(", ") || "none"}\n  ${a.text.replace(/\n/g, " ⏎ ")}${a.strippedSentences > 0 ? `\n  guard stripped ${a.strippedSentences} sentence(s): ${a.stray.join(", ")}` : ""}\n`);
  } catch (e) {
    const err = e as CopilotError;
    rows.push([`${role}: ${q}`, `FAILED: ${err.reason ?? "error"}`, "—", String(err.spent?.calls ?? "—"), "—", "—", "—"]);
    console.log(`✗ ${role} · ${q}: ${err.message ?? String(e)}\n`);
  }
}
await server.close();
const head = ["Question", "Result", "Latency", "Calls", "Input tok", "Output tok", "Cost"];
const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
const line = (r: string[]) => r.map((x, i) => x.padEnd(widths[i])).join(" | ");
console.log(line(head));
console.log(widths.map((n) => "-".repeat(n)).join("-|-"));
for (const r of rows) console.log(line(r));
console.log(`\n${total.ok}/${questions.length} ok · ${(total.ms / 1000).toFixed(1)} s total · ${total.input} input + ${total.output} output tokens · ${formatUsd(total.cost)} (estimated at list price)`);
process.exit(total.ok === questions.length ? 0 : 1);
