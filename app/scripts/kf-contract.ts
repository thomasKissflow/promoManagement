// npm run kf:contract — the Kissflow contract check: every services write once, on [TEST] records, saved to Kissflow
// and read back, then the open [TEST] items rejected (never deleted) and a fresh read to prove the app does not see them.
//
//   npm run kf:contract                        DRY RUN (default, offline): rehearses the whole run on the simulated
//                                              Kissflow seeded with the seed world, D22 applied. No network.
//   npm run kf:contract -- --d22-pending       the same rehearsal as the live app is today (D22 not yet published)
//   npm run kf:contract -- --apply [--gap ms]  LIVE: starts its own Vite dev server on a free port with
//                                              KF_PROXY_WRITES=1, runs through the /kf-proxy middleware (the keys stay
//                                              in that server), paces calls (default 2000 ms apart, at least 1500) and stops the server.
//
// Writes a JSON report to test-results/kf-contract-report.json. Exit code 1 when any write failed.
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import path from "node:path";
import { createServer } from "vite";
import { worldOffsetMs } from "../src/demo/clock";
import { DEMO_DESIGN_NOW } from "../src/seed/constants";
import { buildSeedWorld } from "../src/seed/world";
import { runContract, type ContractResult, type ContractRun } from "../src/services/kissflow/contract";
import { createFakeKissflow } from "../src/services/kissflow/fakeTransport";
import type { KfTransport } from "../src/services/kissflow/transport";
import { connectProxy } from "../src/services/kissflow/transport-proxy";

const APP_DIR = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const GAP = Math.max(1500, Number(args[args.indexOf("--gap") + 1]) || 2000);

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

const mark = { ok: "ok     ", failed: "FAILED ", blocked: "blocked" } as const;
const print = (r: ContractResult) => console.log(`  ${mark[r.outcome]} ${r.write.padEnd(32)} ${r.ms > 0 ? `${(r.ms / 1000).toFixed(1)} s  ` : ""}${r.detail}`);

/** Spaces REST calls out (the tenant sits behind Cloudflare; seeding saw challenges under bursts). */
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

function summary(run: ContractRun, where: string): number {
  const n = (o: ContractResult["outcome"]) => run.results.filter((r) => r.outcome === o).length;
  console.log(`\n${where}: ${n("ok")} ok, ${n("failed")} failed, ${n("blocked")} blocked, of ${run.results.length} steps (${run.calls} Kissflow calls by the writes)`);
  console.log(`Clean-up (rejected, never deleted): ${run.rejected.length === 0 ? "nothing left open" : run.rejected.join("; ")}`);
  console.log(`Rows of the run a fresh read still shows: ${run.leakedIntoWorld.length === 0 ? "none" : run.leakedIntoWorld.join(", ")}`);
  const dir = path.join(APP_DIR, "test-results");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "kf-contract-report.json");
  writeFileSync(file, JSON.stringify({ where, at: new Date().toISOString(), ...run }, null, 1) + "\n");
  console.log(`Report: ${path.relative(process.cwd(), file)}`);
  return n("failed") > 0 || run.leakedIntoWorld.length > 0 ? 1 : 0;
}

async function rehearse(): Promise<number> {
  const d22 = !args.includes("--d22-pending");
  console.log(`kf:contract DRY RUN: rehearsing every write on the simulated Kissflow (seed world, D22 ${d22 ? "applied" : "pending, as live today"}). No network.`);
  const fake = createFakeKissflow({ d22Applied: d22 });
  fake.seedWorld(buildSeedWorld());
  const run = await runContract(fake, { offsetMs: 0, now: () => Date.parse(DEMO_DESIGN_NOW), onResult: print });
  const code = summary(run, "Rehearsal");
  console.log("\nLive run (writes [TEST] records to Promotion_Management_POC_A00): npm run kf:contract -- --apply");
  return code;
}

async function live(): Promise<number> {
  process.env.KF_PROXY_WRITES = "1"; // read by the kf-proxy plugin when the dev server below loads vite.config.ts
  const port = await freePort();
  const server = await createServer({ configFile: path.join(APP_DIR, "vite.config.ts"), root: APP_DIR, logLevel: "error", server: { port, host: "127.0.0.1", strictPort: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  await server.listen();
  try {
    const transport = paced(await connectProxy({ base: `http://127.0.0.1:${port}` }), GAP);
    const st = transport.status();
    if (st.facts.writes?.startsWith("blocked")) throw new Error("the dev proxy still blocks writes");
    const offset = worldOffsetMs(DEMO_DESIGN_NOW, Date.now());
    console.log(`kf:contract LIVE on ${st.appId} (${st.facts.host}) through the dev proxy, calls ${GAP} ms apart, world offset ${offset / 86_400_000} days.`);
    const run = await runContract(transport, { offsetMs: offset, now: () => Date.now(), onResult: print });
    return summary(run, "Live");
  } finally {
    await server.close();
  }
}

(APPLY ? live() : rehearse())
  .then((code) => {
    process.exitCode = code;
  })
  .catch((e: unknown) => {
    console.error(`kf:contract failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  });
