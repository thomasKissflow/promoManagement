// npm run ask:probe -- <plannerAgentId> <reportAgentId> [appId]: a feasibility probe (2 Dec 2026) for running Ask (the
// copilot, F11) and custom reports on Kissflow Custom Agents instead of Gemini. The agents only PLAN: the planner picks
// Ask's own typed tools and arguments, the report agent writes a report spec; code validates both, then runs the real
// tools and computes the report on the seed world. Calls the agents through the dev proxy's /kf-proxy (keys stay
// server-side); the probe agents live on the throwaway Leave Desk app, not on the POC. Prints what it measured.
import path from "node:path";
import { createServer } from "vite";
import { AiError } from "@/ai/gemini";
import { restAgentTransport, jsonText, type AgentTransport } from "@/ai/agents";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { isToolName, runTool, TOOL_DECLARATIONS, type ToolContext } from "@/screens/copilot/tools";

const [plannerId, reportId, appArg] = process.argv.slice(2);
if (plannerId === undefined || reportId === undefined) throw new Error("usage: ask:probe <plannerAgentId> <reportAgentId> [appId]");
const APP = appArg ?? "Leave_Desk_A00";
const root = path.resolve(__dirname, "..");
const w = buildSeedWorld();
const ctx: ToolContext = { role: "claims", asOf: DEMO_DESIGN_NOW, realAsOf: DEMO_DESIGN_NOW, scope: {} };

const server = await createServer({ configFile: path.join(root, "vite.config.ts"), server: { port: 5199, strictPort: false }, logLevel: "error" });
await server.listen();
const origin = (server.resolvedUrls?.local[0] ?? "http://127.0.0.1:5199/").replace(/\/$/, "");
const json = async (r: Response) => {
  const b = (await r.json().catch(() => null)) as unknown;
  if (!r.ok) throw new Error(`proxy ${r.status}: ${JSON.stringify(b).slice(0, 200)}`);
  return b;
};
// The dev proxy reaches only the .env app's agents (the POC). For the probe agents on another app (Leave Desk), call
// Kissflow directly with the access keys from the environment (source the root .env first; the keys are never printed).
const env = process.env;
const direct = APP !== (((await (await fetch(`${origin}/kf-proxy/__status`)).json()) as { appId?: string }).appId ?? "");
const call = async (method: "GET" | "POST", p: string, body?: unknown) => {
  if (!direct) return json(await fetch(`${origin}/kf-proxy${p}`, { method, headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) }));
  const url = `https://${String(env.KF_DOMAIN).replace(/^https?:\/\//, "")}${p.replace("{acc}", String(env.KF_ACCOUNT_ID))}`;
  const r = await fetch(url, { method, headers: { "X-Access-Key-Id": String(env.KF_ACCESS_KEY_ID), "X-Access-Key-Secret": String(env.KF_ACCESS_KEY_SECRET), "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
  return json(r);
};
const t: AgentTransport = restAgentTransport("probe", APP, call, async () => {
  throw new Error("no files in this probe");
});

async function run(agentId: string, input: Record<string, unknown>): Promise<{ item: Record<string, unknown>; ms: number }> {
  const t0 = Date.now();
  const { executionId } = await t.execute(agentId, input);
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const e = await t.execution(agentId, executionId);
    if (e.status === "Failed") throw new Error(`run failed: ${e.error}`);
    if (e.status === "Completed") return { item: e.items[0] ?? {}, ms: Date.now() - t0 };
    if (Date.now() - t0 > 180_000) throw new Error("timeout");
  }
}

// ── 1. Ask: planning over the copilot's own tools ─────────────────────────────────────────────────────────────
const QUESTIONS: Array<{ q: string; expect: string[]; context?: string }> = [
  { q: "Which retailer over-claimed the most this quarter?", expect: ["over_claims_by_partner"] },
  { q: "Where does DN-PG-2291 stand?", expect: ["claim_status"] },
  { q: "How much is left in the Halden Beverages envelope?", expect: ["envelope_position"] },
  { q: "Which disputes are due in the next 7 days?", expect: ["disputes_due"] },
  { q: "What did the agents do overnight?", expect: ["agent_runs"] },
  { q: "How did Summer Chill perform?", expect: ["promotion_summary"] },
  { q: "Top 3 mechanics by return?", expect: ["top_mechanics_by_return"] },
  { q: "Give me the Halden envelope position and the current exception queue.", expect: ["envelope_position", "exception_queue"] },
  { q: "And how much of it is disputed?", expect: ["claim_status"], context: "Earlier turn: Q: Where does DN-PG-2291 stand? A: DN-PG-2291 from Palmgate Hypermarkets claims AED 468,200." },
  { q: "What will the weather be in Dubai tomorrow?", expect: [] }
];
const toolsJson = JSON.stringify(TOOL_DECLARATIONS.map((d) => ({ name: d.name, description: d.description, parameters: "parameters" in d ? d.parameters : { type: "OBJECT", properties: {} } })));
let good = 0;
let ms = 0;
console.log(`ask:probe · planner ${plannerId} · report ${reportId} on ${APP}\n`);
for (const c of QUESTIONS) {
  try {
    const r = await run(plannerId, { question: c.q, tools_json: toolsJson, context: `The user is Mariam Saleh, Claims Analyst at Crescent Bay Distribution.${c.context !== undefined ? ` ${c.context}` : ""}` });
    ms += r.ms;
    const calls = jsonText(r.item.calls_json, "calls") as Array<{ name?: unknown; args?: unknown }>;
    const valid = Array.isArray(calls) && calls.every((x) => isToolName(x.name));
    const names = Array.isArray(calls) ? calls.map((x) => String(x.name)) : [];
    const ok = valid && names.length === c.expect.length && c.expect.every((n) => names.includes(n));
    if (ok) good++;
    const results = valid ? calls.map((x) => runTool(String(x.name), x.args ?? {}, w, ctx)) : [];
    console.log(`${ok ? "✓" : "✗"} ${c.q}  (${(r.ms / 1000).toFixed(1)} s)\n  calls ${JSON.stringify(calls)}${r.item.cannot_answer ? `\n  cannot_answer: ${String(r.item.cannot_answer)}` : ""}`);
    for (const res of results) console.log(`  → ${res.tool} ${res.ok ? "ok" : "refused"}: ${res.summary.join(" ").slice(0, 160)}`);
    console.log();
  } catch (e) {
    console.log(`✗ ${c.q}: ${e instanceof AiError || e instanceof Error ? e.message : String(e)}\n`);
  }
}
console.log(`Ask planning: ${good}/${QUESTIONS.length} chose exactly the expected tools · avg ${(ms / QUESTIONS.length / 1000).toFixed(1)} s per plan\n`);

// ── 2. Custom reports: a spec from the agent, the numbers from code ───────────────────────────────────────────
const partner = (id: string) => w.retailPartners.find((p) => p.id === id)?.name ?? id;
const principal = (id: string) => w.principals.find((p) => p.id === id)?.name ?? id;
const mechanic = (id: string) => w.mechanics.find((m) => m.id === id)?.shortName ?? id;
const DATA: Record<string, Array<Record<string, string | number>>> = {
  claim_lines: w.claimLines.map((l) => {
    const c = w.claims.find((x) => x.id === l.claimId);
    return { claim_id: l.claimId, retailer: partner(c?.partnerId ?? ""), brand_owner: principal(c?.principalId ?? ""), mechanic: mechanic(l.mechanicId), received_month: (c?.receivedAt ?? "").slice(0, 7), claimed: l.claimedAmount, accepted: l.acceptedAmount, disputed: l.disputedAmount, recovered: l.recoveredAmount };
  }),
  promotions: w.promotions.map((p) => ({ promotion: p.name, retailer: partner(p.partnerId), brand_owner: principal(p.principalId), status: p.status, start_month: p.start.slice(0, 7), planned_spend: p.plannedSpend, stores: p.storeIds.length }))
};
const datasetsJson = JSON.stringify([
  { name: "claim_lines", fields: [["claim_id", "text"], ["retailer", "text"], ["brand_owner", "text"], ["mechanic", "text"], ["received_month", "text YYYY-MM"], ["claimed", "number AED"], ["accepted", "number AED"], ["disputed", "number AED"], ["recovered", "number AED"]].map(([name, type]) => ({ name, type, description: name })) },
  { name: "promotions", fields: [["promotion", "text"], ["retailer", "text"], ["brand_owner", "text"], ["status", "text"], ["start_month", "text YYYY-MM"], ["planned_spend", "number AED"], ["stores", "number"]].map(([name, type]) => ({ name, type, description: name })) }
]);
interface Spec { title?: string; dataset?: string; filters?: Array<{ field: string; op: string; value: unknown }>; group_by?: string[]; measures?: Array<{ field: string; agg: string }>; sort?: { field: string; dir: string }; limit?: number | null; chart?: string }
/** Code computes the report: every field and operator is checked against the dataset before a number is made. */
function compute(s: Spec): { rows: Array<Record<string, string | number>>; error: string | null } {
  const rows = DATA[s.dataset ?? ""];
  if (rows === undefined) return { rows: [], error: `unknown dataset ${s.dataset}` };
  const fields = new Set(Object.keys(rows[0] ?? {}));
  const bad = [...(s.group_by ?? []), ...(s.measures ?? []).map((m) => m.field), ...(s.filters ?? []).map((f) => f.field)].filter((f) => f !== "*" && !fields.has(f));
  if (bad.length > 0) return { rows: [], error: `unknown fields ${bad.join(", ")}` };
  const pass = (r: Record<string, string | number>) =>
    (s.filters ?? []).every((f) => {
      const v = r[f.field];
      const x = f.value as never;
      if (f.op === "eq") return String(v).toLowerCase() === String(x).toLowerCase();
      if (f.op === "ne") return String(v).toLowerCase() !== String(x).toLowerCase();
      if (f.op === "gt") return v > x;
      if (f.op === "lt") return v < x;
      if (f.op === "in") return Array.isArray(f.value) && (f.value as unknown[]).map(String).includes(String(v));
      if (f.op === "between") return Array.isArray(f.value) && v >= (f.value as never[])[0] && v <= (f.value as never[])[1];
      return false;
    });
  const groups = new Map<string, Array<Record<string, string | number>>>();
  for (const r of rows.filter(pass)) {
    const k = (s.group_by ?? []).map((g) => String(r[g])).join(" · ");
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  let out = [...groups.entries()].map(([k, rs]) => {
    const o: Record<string, string | number> = {};
    (s.group_by ?? []).forEach((g, i) => (o[g] = k.split(" · ")[i] ?? ""));
    for (const m of s.measures ?? []) {
      const vals = rs.map((r) => Number(r[m.field] ?? 0));
      const key = `${m.agg}_${m.field}`;
      o[key] = m.agg === "count" ? rs.length : m.agg === "sum" ? vals.reduce((a, b) => a + b, 0) : m.agg === "avg" ? Math.round(vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length)) : m.agg === "min" ? Math.min(...vals) : Math.max(...vals);
    }
    return o;
  });
  if (s.sort !== undefined) {
    const f = Object.keys(out[0] ?? {}).find((k) => k === s.sort?.field || k.endsWith(`_${s.sort?.field}`)) ?? s.sort.field;
    out = out.sort((a, b) => (s.sort?.dir === "asc" ? 1 : -1) * (Number(a[f]) - Number(b[f]) || String(a[f]).localeCompare(String(b[f]))));
  }
  return { rows: typeof s.limit === "number" ? out.slice(0, s.limit) : out, error: null };
}
const REQUESTS = [
  "Total disputed amount by retailer, largest first, as a bar chart",
  "Top 5 promotions by planned spend",
  "Claimed versus accepted by month for Palmgate Hypermarkets",
  "How many claim lines per mechanic, and the average claimed amount",
  "Show staff salaries by department"
];
let specs = 0;
for (const req of REQUESTS) {
  try {
    const r = await run(reportId, { request: req, datasets_json: datasetsJson });
    const spec = jsonText(r.item.spec_json, "spec") as Spec;
    const c = compute(spec);
    if (c.error === null) specs++;
    console.log(`${c.error === null ? "✓" : "✗"} ${req}  (${(r.ms / 1000).toFixed(1)} s)\n  spec ${JSON.stringify(spec)}${r.item.unsupported ? `\n  unsupported: ${String(r.item.unsupported)}` : ""}\n  ${c.error ?? `rows: ${JSON.stringify(c.rows.slice(0, 5))}`}\n`);
  } catch (e) {
    console.log(`✗ ${req}: ${e instanceof Error ? e.message : String(e)}\n`);
  }
}
console.log(`Reports: ${specs}/${REQUESTS.length} specs code could compute`);
await server.close();
process.exit(0);
