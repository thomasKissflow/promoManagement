// npm run kf:check — the manual live check of the Kissflow read side (Phase 6 part 1). Not part of the test suites.
//
//   npm run kf:check                 hydrate the live app through the dev proxy: counts per flow against the seeding
//                                    plan, the hydrated world's integrity errors, and the hydration time.
//   npm run kf:check -- --replay [dir]
//                                    offline: hydrate from the seeding payloads (default: the backend worktree's
//                                    runs/promotion-governance/seed/payloads) and compare the result with the app's
//                                    own seed world, field by field. Proves the inverse mapping before seeding ends.
//
// Reads only. It starts its own Vite dev server on a free port (the /kf-proxy middleware lives there), reads, and
// stops it. Keys stay in that server process; this script never sees or prints them.
import { createServer as createNetServer } from "node:net";
import path from "node:path";
import { createServer } from "vite";
import { COLLECTION_KEYS, type World } from "../src/domain/types";
import { hydrate, noSeriesCache, type Hydrated, type HydrateProgress } from "../src/services/kissflow/hydrate";
import planCounts from "../src/services/kissflow/plan-counts.json";
import { createFixtureTransport } from "../src/services/kissflow/transport-fixture";
import { connectProxy } from "../src/services/kissflow/transport-proxy";
import { integrityErrors } from "../src/seed/integrity";
import { buildSeedWorld } from "../src/seed/world";
import { replayRows } from "./kf-replay";

const APP_DIR = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const replayAt = args.indexOf("--replay");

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

const pad = (s: string | number, n: number) => String(s).padEnd(n);
const lpad = (s: string | number, n: number) => String(s).padStart(n);

function progressPrinter(): (p: HydrateProgress) => void {
  const done = new Set<string>();
  return (p) => {
    for (const f of p.flows)
      if ((f.state === "done" || f.state === "failed" || f.state === "cached") && !done.has(f.key)) {
        done.add(f.key);
        process.stdout.write(`  ${f.state === "failed" ? "✗" : "·"} ${f.name} ${f.rows}${f.state === "failed" ? ` (${f.error})` : ""}\n`);
      }
  };
}

function report(h: Hydrated, title: string): void {
  const plan = new Map(planCounts.flows.map((f) => [f.flowId, f.rows]));
  console.log(`\n${title}`);
  console.log(`${pad("Flow", 22)}${lpad("read", 7)}${lpad("plan", 7)}  state`);
  let read = 0, planned = 0;
  for (const f of h.flows) {
    const p = plan.get(f.flowId) ?? 0;
    read += f.rows;
    planned += p;
    const mark = f.state === "failed" ? `FAILED: ${f.error}` : f.rows === p ? "ok" : f.rows < p ? `${p - f.rows} not in Kissflow yet` : `${f.rows - p} more than planned`;
    console.log(`${pad(f.name, 22)}${lpad(f.rows, 7)}${lpad(p, 7)}  ${mark}${f.ms !== null ? ` (${f.ms} ms)` : ""}`);
  }
  const failed = h.flows.filter((f) => f.state === "failed").length;
  console.log(`${pad("Total", 22)}${lpad(read, 7)}${lpad(planned, 7)}  ${h.flows.length} flows, ${failed} failed`);
  console.log(`\nWorld: ${COLLECTION_KEYS.map((k) => `${k} ${(h.world[k] as unknown[]).length}`).join(", ")}`);
  console.log(`\nIntegrity errors: ${h.integrity.length}`);
  for (const e of h.integrity.slice(0, 25)) console.log(`  - ${e}`);
  if (h.integrity.length > 25) console.log(`  … ${h.integrity.length - 25} more`);
  // Controller note 1 (T3.5 gate): live reads stageEnteredAt from the latest moving activity row; after seed-s3 writes the
  // stage-entry rows it equals the seed's on every seeded activity (an activity moved live since then differs, rightly).
  const seed = buildSeedWorld();
  const ages = seed.promotions.flatMap((p) => {
    const want = p.tradeActivity?.stageEnteredAt ?? null;
    const got = h.world.promotions.find((x) => x.id === p.id)?.tradeActivity?.stageEnteredAt ?? null;
    return want === null || got === null || Date.parse(want) === Date.parse(got) ? [] : [`${p.id} at ${p.tradeActivity?.stageCode}: seed ${want}, live ${got}`];
  });
  console.log(`\nStage ages vs the seed (stageEnteredAt): ${ages.length} differ`);
  for (const e of ages.slice(0, 10)) console.log(`  - ${e}`);
  console.log(`\nMapping warnings: ${h.warnings.length}`);
  for (const e of h.warnings.slice(0, 15)) console.log(`  - ${e}`);
  if (h.warnings.length > 15) console.log(`  … ${h.warnings.length - 15} more`);
  console.log(`\nHydration time: ${(h.ms / 1000).toFixed(1)} s`);
}

/** Field-level differences between two worlds, counted per collection.field, with one example each. */
function diffWorlds(expected: World, actual: World): void {
  console.log("\nReplay vs the app's seed world (unshifted):");
  let clean = 0;
  for (const key of COLLECTION_KEYS) {
    const exp = expected[key] as Array<{ id: string }>, act = actual[key] as Array<{ id: string }>;
    const byId = new Map(act.map((r) => [r.id, r]));
    const missing = exp.filter((r) => !byId.has(r.id)).map((r) => r.id);
    const extra = act.filter((r) => !exp.some((e) => e.id === r.id)).map((r) => r.id);
    const fields = new Map<string, { n: number; example: string }>();
    for (const e of exp) {
      const a = byId.get(e.id);
      if (a === undefined) continue;
      for (const f of new Set([...Object.keys(e), ...Object.keys(a)])) {
        const ev = JSON.stringify((e as Record<string, unknown>)[f] ?? null), av = JSON.stringify((a as Record<string, unknown>)[f] ?? null);
        if (ev !== av) {
          const hit = fields.get(f) ?? { n: 0, example: `${e.id}: seed ${ev.slice(0, 90)} ≠ read ${av.slice(0, 90)}` };
          hit.n++;
          fields.set(f, hit);
        }
      }
    }
    if (missing.length === 0 && extra.length === 0 && fields.size === 0) {
      clean++;
      continue;
    }
    console.log(`  ${key}: ${exp.length} seed / ${act.length} read${missing.length ? `, missing ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? "…" : ""}` : ""}${extra.length ? `, extra ${extra.slice(0, 4).join(", ")}${extra.length > 4 ? "…" : ""}` : ""}`);
    for (const [f, x] of fields) console.log(`      ${f} ×${x.n}  e.g. ${x.example}`);
  }
  console.log(`  ${clean} of ${COLLECTION_KEYS.length} collections identical`);
}

async function live(): Promise<void> {
  const port = await freePort();
  const server = await createServer({ configFile: path.join(APP_DIR, "vite.config.ts"), root: APP_DIR, logLevel: "error", server: { port, host: "127.0.0.1", strictPort: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  await server.listen();
  try {
    const transport = await connectProxy({ base: `http://127.0.0.1:${port}` });
    const st = transport.status();
    console.log(`Kissflow live check: app ${st.appId} on ${st.facts.host} through the dev proxy (reads only; ${st.facts.writes})`);
    const h = await hydrate(transport, { offsetMs: 0, cache: noSeriesCache, lanes: 2, onProgress: progressPrinter() });
    report(h, "Counts per flow (read from Kissflow vs the seeding plan):");
  } finally {
    await server.close();
  }
}

async function replay(dir: string): Promise<void> {
  console.log(`Offline replay of the seeding payloads in ${dir}`);
  const transport = createFixtureTransport(replayRows(dir), { label: "seeding payloads" });
  const h = await hydrate(transport, { offsetMs: 0, cache: noSeriesCache, lanes: 4 });
  report(h, "Counts per flow (payload rows vs the seeding plan):");
  const seed = buildSeedWorld();
  console.log(`\nSeed world integrity errors (control): ${integrityErrors(seed).length}`);
  diffWorlds(seed, h.world);
}

const main = replayAt >= 0 ? replay(args[replayAt + 1] ?? path.resolve(APP_DIR, "..", "..", "Promotion Management-backend", "runs", "promotion-governance", "seed", "payloads")) : live();
main.catch((e: unknown) => {
  console.error(`kf:check failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
