#!/usr/bin/env node
// Phase 5 seeding, step 1: export the UI's deterministic seed world (unshifted, authored around
// DEMO_DESIGN_NOW 2026-09-24T09:00:00+04:00) to runs/promotion-governance/seed/seed-world.json, plus
// seed/derived.json: the values the UI never stores but computes (envelope positions, authority routing,
// claim-line matching, execution coverage, claim-pack figures, uplift). They are computed HERE by the app's
// own pure engines (app/src/domain/engines), so Kissflow's plain Number fields (D15: no runtime aggregates)
// get exactly the numbers the screens show ("code computes").
//
// usage   node tooling/kf/seed/export-seed.mjs [--app "<main checkout>/app"] [--out <file>] [--derived <file>]
//
// It bundles app/src/seed/world.ts + app/src/domain/engines with the app's own esbuild (alias "@" -> app/src)
// into a temp dir outside both checkouts and imports them. Nothing in the main checkout is written.
// Offline: no network, no Kissflow calls.
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const APP = resolve(flag("--app") || join(ROOT, "..", "Promotion Management", "app"));
const OUT = resolve(flag("--out") || join(ROOT, "runs/promotion-governance/seed/seed-world.json"));
const DERIVED = resolve(flag("--derived") || join(dirname(OUT), "derived.json"));
const entry = join(APP, "src/seed/world.ts");
if (!existsSync(entry)) { console.error(`seed entry not found: ${entry} (pass --app)`); process.exit(2); }

const esbuild = createRequire(join(APP, "package.json"))("esbuild");
const tmp = mkdtempSync(join(tmpdir(), "pg-seed-export-"));
try {
  const bundle = join(tmp, "world.mjs");
  await esbuild.build({
    stdin: { contents: 'export { buildSeedWorld } from "@/seed/world"; export { DEMO_DESIGN_NOW, SEED_VERSION } from "@/seed/constants"; export * as engines from "@/domain/engines";', resolveDir: join(APP, "src"), loader: "ts" },
    bundle: true, format: "esm", platform: "node", target: "node20", outfile: bundle,
    alias: { "@": join(APP, "src") }, logLevel: "error"
  });
  const { buildSeedWorld, DEMO_DESIGN_NOW, SEED_VERSION, engines: E } = await import(pathToFileURL(bundle).href);
  const world = buildSeedWorld();
  const derived = computeDerived(world, E, DEMO_DESIGN_NOW);
  const json = JSON.stringify(world, null, 2) + "\n";
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, json);
  const counts = Object.fromEntries(Object.entries(world).map(([k, v]) => [k, Array.isArray(v) ? v.length : typeof v]));
  const total = Object.values(counts).reduce((a, n) => a + (typeof n === "number" ? n : 0), 0);
  console.log(`wrote ${OUT}`);
  console.log(`design instant ${DEMO_DESIGN_NOW}, app SEED_VERSION ${SEED_VERSION} (unshifted world)`);
  console.log(`collections ${Object.keys(world).length}, records ${total}, sha256 ${createHash("sha256").update(json).digest("hex").slice(0, 16)}`);
  console.log(JSON.stringify(counts));
  writeFileSync(DERIVED, JSON.stringify(derived, null, 2) + "\n");
  console.log(`wrote ${DERIVED} (${Object.entries(derived).filter(([k]) => k !== "_meta").map(([k, v]) => `${k} ${Object.keys(v).length}`).join(", ")}; errors ${derived._meta.errors.length})`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// ── derived values, one pure-engine call per record (errors are recorded, never swallowed) ─────────────────
function computeDerived(w, E, now) {
  const errors = [];
  const safe = (what, fn) => { try { return fn(); } catch (e) { errors.push(`${what}: ${e.message}`); return undefined; } };
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
  const out = { _meta: { by: "app/src/domain/engines (pure; same functions the screens use)", designNow: now, errors } };

  out.authority = {};
  for (const p of w.promotions) {
    const d = safe(`authority ${p.id}`, () => E.authorityForPromotion(p, w));
    if (d) out.authority[p.id] = pick(d, ["requiredLevel", "authorityRequired", "approverTitle", "label", "matchedRuleIds", "fallback"]);
  }
  out.envelopes = {};
  for (const env of w.supportEnvelopes) {
    const d = safe(`envelope ${env.id}`, () => E.envelopePosition(env, w, { thresholds: E.thresholdsFromPolicy(w.policies[0]) }));
    if (d) out.envelopes[env.id] = pick(d, ["cap", "committed", "claimed", "settled", "available", "utilisation", "tone", "committingPromotionIds"]);
  }
  out.matches = {};
  for (const l of w.claimLines) {
    const m = safe(`match ${l.id}`, () => E.matchClaimLine(w, l.id));
    if (m) out.matches[l.id] = {
      checks: m.checks, confidence: m.confidence, duplicateOfLineId: m.duplicateOfLineId, reasons: m.reasons,
      calc: pick(m.calc, ["formula", "eligibleQty", "expectedAmount", "variance", "variancePct", "toleranceAmount", "withinTolerance", "state", "working"]),
      gate: { proof: m.gate.proof, required: m.gate.requiredStoreIds.length, verified: m.gate.verifiedStoreIds.length, blocked: m.gate.blockedStoreIds.length, heldAmount: m.gate.heldAmount, provenAmount: m.gate.provenAmount, coverage: m.gate.coverage }
    };
  }
  out.execution = {};
  for (const p of w.promotions) {
    const x = safe(`execution ${p.id}`, () => E.executionStatus(p, w.evidence, w.storeVisits));
    if (x) out.execution[p.id] = { total: x.total, verified: x.verifiedStoreIds.length, issues: x.issues.length, notVisited: x.notVisitedStoreIds.length, missed: x.missedStoreIds.length, text: x.text };
  }
  out.claimPacks = {};
  for (const cp of w.claimPacks) {
    const f = safe(`claimPack ${cp.id}`, () => E.claimPackFigures(w, cp.id));
    if (f) out.claimPacks[cp.id] = pick(f, ["amount", "evidenceCoverage", "meetsCoveragePolicy", "byMechanic", "settlementIds"]);
  }
  out.uplift = {};
  for (const sc of w.scorecards) {
    const u = safe(`uplift ${sc.promotionId}`, () => E.upliftReview(w, sc.promotionId));
    if (u) out.uplift[sc.promotionId] = pick(u, ["baselineUnits", "actualUnits", "grossIncrementalUnits", "cannibalisedUnits", "dipUnits", "netIncrementalUnits", "upliftPct", "netUpliftPct", "spend", "incrementalRevenue", "incrementalMargin", "roi", "byMechanic"]);
  }
  return out;
}
