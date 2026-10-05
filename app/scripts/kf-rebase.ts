// Rebase T2.5 on the live app (design v2 §10.3): retire the legacy PG Promotion items, then seed slice S2 through the
// app's own writer (forward.ts mapping, step walks, read-back), so there is one mapping, not two.
//
//   npm run kf:rebase -- plan                         what retire and seed-s2 would do (read-only)
//   npm run kf:rebase -- retire --apply               reject open legacy items "[RETIRED] rebase phase 2"; re-title
//                                                     legacy drafts "[RETIRED] …" (a draft cannot be rejected; D43)
//   npm run kf:rebase -- seed-s2 --apply [--only PRM-2026-0142,…] [--gap 2000]
//                                                     create each S2 trade activity, walk it to its stage code's step,
//                                                     and update its existing line rows in place (D50 aliases the
//                                                     retired item's other children to the new activity)
//   npm run kf:rebase -- seed-s2 --apply --fake       the same writes against the simulated Kissflow (same graph, same
//                                                     step rights), seeded with the legacy items: a rehearsal, no network
// Nothing is ever deleted. Requests are spaced (default 2000 ms; the tenant sits behind Cloudflare).
import { createServer as createNetServer } from "node:net";
import path from "node:path";
import { createServer } from "vite";
import type { Promotion, PromotionLine, World } from "../src/domain/types";
import { legacyStageStatus } from "../src/domain/engines/stageCompat";
import { buildSeedWorld } from "../src/seed/world";
import { createFakeKissflow } from "../src/services/kissflow/fakeTransport";
import { FLOWS } from "../src/services/kissflow/flows";
import { hydrate, noSeriesCache } from "../src/services/kissflow/hydrate";
import type { KfIdMap } from "../src/services/kissflow/inverse";
import type { KfTransport } from "../src/services/kissflow/transport";
import { connectProxy } from "../src/services/kissflow/transport-proxy";
import { persistChange } from "../src/services/kissflow/writer";

const APP_DIR = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const CMD = args[0] ?? "plan";
const APPLY = args.includes("--apply");
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const GAP = Math.max(1500, Number(flag("--gap") ?? 2000));
const FAKE = args.includes("--fake");
const ONLY = flag("--only")?.split(",").map((s) => s.trim()).filter(Boolean);
const NOTE = "[RETIRED] rebase phase 2";
const P = FLOWS.promotion.id;
type Row = Record<string, unknown>;
const rowsOf = (b: unknown): Row[] => (Array.isArray(b) ? b : ((b as { Data?: Row[]; data?: Row[] })?.Data ?? (b as { data?: Row[] })?.data ?? [])) as Row[];
const say = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createNetServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });
}

function paced(t: KfTransport, gapMs: number): KfTransport {
  let next = 0;
  return {
    ...t,
    kind: t.kind,
    trace: t.trace,
    listAll: (f, o) => t.listAll(f, o),
    status: () => t.status(),
    async api(method, p, body) {
      const wait = next - Date.now();
      next = Math.max(Date.now(), next) + gapMs;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return t.api(method, p, body);
    }
  };
}

async function listView(t: KfTransport, view: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const rs = rowsOf(await t.api("POST", `/process/2/{acc}/${P}/myitems/${view}?apply_preference=false&page_size=200&page_number=${page}`, {}));
    out.push(...rs);
    if (rs.length < 200) break;
  }
  return out;
}

const aiidsOf = (it: Row): string[] => {
  const ctx = Array.isArray(it._current_context) ? (it._current_context as Row[]) : [];
  const ids = ctx.map((c) => String(c._context_activity_instance_id ?? "")).filter(Boolean);
  if (ids.length === 0 && it._activity_instance_id) ids.push(String(it._activity_instance_id));
  return ids;
};
const isLegacy = (it: Row) => !it.Stage_Code;
const title = (it: Row) => String(it.Promotion_Title ?? "");

async function retire(t: KfTransport): Promise<void> {
  const open = (await listView(t, "inprogress")).filter(isLegacy);
  const drafts = (await listView(t, "draft")).filter((d) => isLegacy(d) && !title(d).startsWith("[RETIRED]"));
  say(`legacy in progress: ${open.length}; legacy drafts to re-title: ${drafts.length}`);
  for (const it of open) {
    // the my-items list does not carry the current task; the admin item read does (_current_context)
    const detail = (await t.api("GET", `/process/2/{acc}/admin/${P}/${String(it._id)}`)) as Row;
    const aiids = aiidsOf({ ...detail, _activity_instance_id: undefined });
    it._current_step = (Array.isArray(detail._current_context) ? (detail._current_context as Row[])[0]?._context_current_step : undefined) ?? detail._current_step;
    say(`  ${APPLY ? "reject" : "would reject"} ${String(it._id)} ${String(it.Promotion_Reference ?? "")} "${title(it)}" at ${String(it._current_step ?? "?")} (${aiids.length} task)`);
    if (!APPLY) continue;
    if (aiids.length === 0) throw new Error(`${String(it._id)}: no activity instance to reject`);
    await t.api("POST", `/process/2/{acc}/${P}/${String(it._id)}/${aiids[0]}/reject`, { Note: NOTE });
  }
  for (const d of drafts) {
    const aiids = aiidsOf(d);
    say(`  ${APPLY ? "re-title" : "would re-title"} draft ${String(d._id)} "${title(d)}"`);
    if (!APPLY) continue;
    if (aiids.length === 0) throw new Error(`${String(d._id)}: draft has no activity instance`);
    await t.api("POST", `/process/2/{acc}/${P}/${String(d._id)}/${aiids[0]}`, { Promotion_Title: `[RETIRED] ${title(d)}`.slice(0, 250) });
  }
  if (APPLY) {
    const left = (await listView(t, "inprogress")).filter(isLegacy);
    say(`legacy items still in progress after retire: ${left.length}`);
    if (left.length) throw new Error(`${left.length} legacy item(s) still in progress`);
  }
}

// A funds decision is written at Funds review, which the start step cannot do. An activity sent back by funds review, or
// ended there (D51: before approval a cancel is the initiator's withdraw), first stops at Funds review with its decision,
// then moves back or ends: the history Kissflow would have recorded.
function hopsOf(p: Promotion): Promotion[] {
  const code = p.tradeActivity?.stageCode;
  if (p.tradeActivity === undefined || !p.approvals.some((a) => a.step === "funds") || (code !== "ACT.REQ" && code !== "ACT.CANCELLED")) return [p];
  const atFunds = structuredClone(p);
  const ta = atFunds.tradeActivity!;
  ta.stageCode = "ACT.FUNDS";
  ta.cancellation = { ...ta.cancellation, activityCancelled: false, cancellationReason: null };
  Object.assign(atFunds, legacyStageStatus("ACT.FUNDS"));
  return [atFunds, p];
}

async function seedS2(t: KfTransport): Promise<void> {
  const seed = buildSeedWorld();
  const skuCode = new Map(seed.skus.map((s) => [s.id, s.code] as const));
  const targets = seed.promotions.filter((p) => p.tradeActivity !== undefined && (!ONLY || ONLY.includes(p.id)));
  say(`S2 trade activities to seed: ${targets.length}${ONLY ? ` (of ${seed.promotions.filter((p) => p.tradeActivity).length}, --only)` : ""}`);
  for (const p of targets) say(`  ${p.id} ${p.name}: ${p.tradeActivity?.stageCode} (${seed.promotionLines.filter((l) => l.promotionId === p.id).length} lines)`);
  const h = await hydrate(t, { offsetMs: 0, cache: noSeriesCache });
  say(`live hydrated in ${(h.ms / 1000).toFixed(1)} s: ${h.world.promotions.length} promotions (${h.world.promotions.filter((p) => p.tradeActivity).length} trade activities), ${h.world.promotionLines.length} lines; warnings ${h.warnings.length}`);
  const already = new Set(h.world.promotions.filter((p) => p.tradeActivity !== undefined).map((p) => p.id));
  const ids: KfIdMap = h.ids;
  let before: World = structuredClone(h.world);
  const failed: string[] = [];
  for (const p of targets) {
    if (already.has(p.id)) { say(`  ${p.id}: already a trade activity live, skipped`); continue; }
    // the new item is created, not the retired legacy one updated: drop the legacy row and its id from the before-world
    before = { ...before, promotions: before.promotions.filter((x) => x.id !== p.id) };
    ids.byBusinessId.promotion.delete(p.id);
    // Kissflow keeps the SKU code, not the seed's internal SKU id (inverse.ts: "skus.id: the SKU code")
    const seedLines = new Map(seed.promotionLines.filter((l) => l.promotionId === p.id).map((l) => [l.id, { ...l, skuId: l.skuId === null ? null : (skuCode.get(l.skuId) ?? l.skuId) }] as const));
    const hops = hopsOf(p);
    if (!APPLY) { say(`  would create ${p.id} and walk it to ${hops.map((h) => h.tradeActivity?.stageCode).join(" → ")}; update ${seedLines.size} lines`); continue; }
    const t0 = Date.now();
    try {
      for (const [i, hop] of hops.entries()) {
        const after: World = {
          ...before,
          promotions: [...before.promotions.filter((x) => x.id !== p.id), structuredClone(hop)],
          promotionLines: i > 0 ? before.promotionLines : before.promotionLines.map((l) => (seedLines.has(l.id) ? (structuredClone(seedLines.get(l.id)) as PromotionLine) : l)).concat([...seedLines.values()].filter((l) => !before.promotionLines.some((x) => x.id === l.id)).map((l) => structuredClone(l)))
        };
        const rep = await persistChange({ transport: t, ids, offsetMs: 0 }, before, after, ["promotions", "promotionLines"]);
        say(`  ${p.id} → ${hop.tradeActivity?.stageCode}: ${rep.calls} calls in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${rep.steps.slice(0, 3).join(" | ")}${rep.steps.length > 3 ? ` (+${rep.steps.length - 3})` : ""}${rep.waiting.length ? `; waiting: ${rep.waiting.join(", ")}` : ""}`);
        before = after;
      }
    } catch (e) {
      if (!FAKE) throw e;
      failed.push(`${p.id} (${p.tradeActivity?.stageCode}): ${e instanceof Error ? e.message : String(e)}`);
      say(`  ${p.id}: FAILED ${e instanceof Error ? e.message : String(e)}`);
      before = { ...before, promotions: before.promotions.filter((x) => x.id !== p.id) };
      ids.byBusinessId.promotion.delete(p.id);
    }
  }
  if (failed.length) throw new Error(`${failed.length} of ${targets.length} refused:\n  ${failed.join("\n  ")}`);
}

// The simulated Kissflow as the live app stands before seed-s2: the legacy items (no trade activity) and their lines.
function fakeLive(): KfTransport {
  const fake = createFakeKissflow({ d22Applied: true });
  const w = buildSeedWorld();
  fake.seedWorld({ ...w, promotions: w.promotions.map((p) => { const { tradeActivity: _t, ...legacy } = p; return legacy as Promotion; }) });
  return fake;
}

async function main(): Promise<number> {
  if (!["plan", "retire", "seed-s2"].includes(CMD)) {
    console.error("usage: npm run kf:rebase -- plan | retire [--apply] | seed-s2 [--apply] [--only PRM-…] [--gap ms]");
    return 2;
  }
  if (FAKE) {
    if (CMD !== "seed-s2") { console.error("--fake rehearses seed-s2 only"); return 2; }
    say(`seed-s2 ${APPLY ? "(APPLY)" : "(dry run)"} against the simulated Kissflow`);
    try { await seedS2(fakeLive()); return 0; } catch (e) { console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`); return 1; }
  }
  const port = await freePort();
  process.env.KF_PROXY_WRITES = APPLY ? "1" : "";
  const server = await createServer({ configFile: path.join(APP_DIR, "vite.config.ts"), root: APP_DIR, logLevel: "error", server: { port, host: "127.0.0.1", strictPort: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  await server.listen();
  try {
    const t = paced(await connectProxy({ base: `http://127.0.0.1:${port}` }), GAP);
    say(`${CMD} ${APPLY ? "(APPLY)" : "(dry run)"} through ${t.status().label}`);
    if (CMD === "retire" || CMD === "plan") await retire(t);
    if (CMD === "seed-s2" || CMD === "plan") await seedS2(t);
    return 0;
  } catch (e) {
    console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  } finally {
    await server.close();
  }
}
process.exit(await main());
