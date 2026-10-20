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
//
// Rebase T3.3 / T3.5 (design v2 §10.3, D53, checklist §2.6):
//   npm run kf:rebase -- retire-claims [--apply]     reject every OPEN legacy PG Claim item "[RETIRED] rebase phase 3"
//                                                     (on the legacy claim graph, before the PG Deduction graph is
//                                                     published; completed legacy items stay Completed and are left out
//                                                     on read once a deduction with the same id exists)
//   npm run kf:rebase -- seed-s3 [--apply] [--only DN-PG-2291,…] [--gap 2000]
//                                                     slice S3 through the writer: the 12 deductions created with their
//                                                     business ids and walked to their stage codes (claim lines and
//                                                     documents updated in place), the 14 settlements made posting sets
//                                                     with their PG Posting Line rows, the dispute routes, the Settler's
//                                                     overnight runs re-worded as line clearance (D55), then the
//                                                     activities (PRM-2026-0145 to finance review) and their line claims,
//                                                     and one moving activity-log row at each stageEnteredAt (note 1);
//                                                     history a later step writes waits in the writer's SOFT set (D64)
//   npm run kf:rebase -- seed-s3 --apply --fake       the same against the simulated Kissflow seeded with the S2 live
//                                                     state (open legacy claims already retired), run twice: the second
//                                                     run must write nothing; then an interrupted first run (a deduction
//                                                     created but left at Intake) re-run: it is walked on, not re-created
// Rebase T4.2 (Phase 4, D124, D131):
//   npm run kf:rebase -- seed-s4 [--apply] [--gap 2000]
//                                                     slice S4 through the writer: the two claim-loop deductions created
//                                                     with their business ids and walked to their stage codes (Matching
//                                                     writes the route and the claimers; the claim step the claim), then
//                                                     the four PG Change Request items (three cancels submitted, so
//                                                     Completed at once, M2; the revise left a draft at Request). No
//                                                     existing record changes. Idempotent: what is live already is skipped.
//   npm run kf:rebase -- seed-s4 --apply --fake       the same against the simulated Kissflow seeded with the S3 world,
//                                                     run twice (the second must write nothing), then read back
// Rebase T5.2 (Phase 5, D136–D141):
//   npm run kf:rebase -- seed-s5 [--apply] [--gap 2000]
//                                                     slice S5 through the writer: the element catalogue (PG Agreement
//                                                     Element rows), the two agreements created at Draft with their term and
//                                                     annexure rows and walked to their stage codes (levels stamped at their
//                                                     steps, the principal's decision at Principal approval), then each rebate
//                                                     settlement with its accruals and posting set (walked to Completed,
//                                                     Posting approval or left at Finance review). Idempotent.
//   npm run kf:rebase -- seed-s5 --apply --fake       the same against the simulated Kissflow seeded with the S4 world,
//                                                     run twice (the second must write nothing), then read back
// A re-run resumes: a deduction already live is skipped only when its stage and its lines' match equal S3's; one a
// failed run left short is walked on from where it stands and its lines updated in place (fix-1, safety-3).
// Nothing is ever deleted. Requests are spaced (default 2000 ms; the tenant sits behind Cloudflare).
import { createServer as createNetServer } from "node:net";
import path from "node:path";
import { createServer } from "vite";
import type { Promotion, PromotionLine, World } from "../src/domain/types";
import { formatAed } from "../src/lib/format";
import { legacyPairFor } from "../src/services/legacyStage";
import { buildS2World, buildS3World, buildS4World, buildSeedWorld } from "../src/seed/world";
import { S4_CHANGE_IDS, S4_DEDUCTION_IDS } from "../src/seed/sliceS4";
import { approvalDecisionsOfRecord } from "../src/domain/engines";
import { integrityErrors } from "../src/seed/integrity";
import type { FakeKissflow, FakeOptions } from "../src/services/kissflow/fakeTransport";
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
const NOTE3 = "[RETIRED] rebase phase 3";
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

async function listView(t: KfTransport, view: string, flowId = P): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const rs = rowsOf(await t.api("POST", `/process/2/{acc}/${flowId}/myitems/${view}?apply_preference=false&page_size=200&page_number=${page}`, {}));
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
  Object.assign(atFunds, legacyPairFor("ACT.FUNDS"));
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

// ── Phase 3 (T3.3 / T3.5) ─────────────────────────────────────────────────────────────────────────────────────────
const CL = FLOWS.claim.id;
/** A legacy PG Claim item: no PG Deduction fields (rebase T3.1 Statement section). */
const isLegacyClaim = (it: Row) => !it.Intake_Channel && !it.Statement_Reference;

/**
 * D53 retire procedure, step 2: reject every OPEN legacy claim item with "[RETIRED] rebase phase 3" on the legacy claim
 * graph (where Reject is shown), before apply-rebase-t35 replaces the graph. Completed items cannot be rejected and stay
 * Completed; the reader leaves them out once seed-s3 creates the deduction with the same business id.
 */
async function retireClaims(t: KfTransport): Promise<void> {
  const open = (await listView(t, "inprogress", CL)).filter(isLegacyClaim);
  say(`legacy claim items in progress: ${open.length}`);
  for (const it of open) {
    const detail = (await t.api("GET", `/process/2/{acc}/admin/${CL}/${String(it._id)}`)) as Row;
    const aiids = aiidsOf({ ...detail, _activity_instance_id: undefined });
    const step = (Array.isArray(detail._current_context) ? (detail._current_context as Row[])[0]?._context_current_step : undefined) ?? detail._current_step;
    say(`  ${APPLY ? "reject" : "would reject"} ${String(it._id)} ${String(it.Claim_Reference ?? "")} at ${String(step ?? "?")} with "${NOTE3}"`);
    if (!APPLY) continue;
    if (aiids.length === 0) throw new Error(`${String(it._id)}: no activity instance to reject`);
    await t.api("POST", `/process/2/{acc}/${CL}/${String(it._id)}/${aiids[0]}/reject`, { Note: NOTE3 });
  }
  if (APPLY) {
    const left = (await listView(t, "inprogress", CL)).filter(isLegacyClaim);
    say(`legacy claim items still in progress after retire-claims: ${left.length}`);
    if (left.length) throw new Error(`${left.length} legacy claim item(s) still in progress`);
  }
}

/** Writes one step of the slice through the writer and reports it (or, in a dry run, says what it would do). */
async function step(t: KfTransport, ids: KfIdMap, label: string, before: World, after: World, touched: Parameters<typeof persistChange>[3]): Promise<number> {
  const t0 = Date.now();
  const rep = await persistChange({ transport: t, ids, offsetMs: 0 }, before, after, touched);
  const writes = rep.steps.length;
  say(`  ${label}: ${rep.calls} calls in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${rep.steps.slice(0, 3).join(" | ")}${rep.steps.length > 3 ? ` (+${rep.steps.length - 3})` : ""}${rep.waiting.length ? `; waiting (D64 SOFT): ${rep.waiting.slice(0, 6).join(", ")}${rep.waiting.length > 6 ? ` (+${rep.waiting.length - 6})` : ""}` : ""}`);
  return writes;
}

/**
 * Seed slice S3 live (checklist §2.6), idempotent. The deductions first (new items with the legacy business ids,
 * walked to their stage codes), so the posting sets, disputes and the activity's Deduction reference resolve to them.
 * Records are replaced one at a time by their S3 version; only S3's own fields are carried onto what Kissflow holds for
 * settlements, claim lines and disputes, so a second run finds nothing to write. Returns the number of writes made.
 */
async function seedS3(t: KfTransport): Promise<number> {
  const s2 = buildS2World();
  // Slice S3 alone: S4's claim-loop deductions are seed-s4's (D124).
  const seed = buildS3World();
  const skuCode = new Map(seed.skus.map((s) => [s.id, s.code] as const));
  const coded = <T extends { skuId: string | null }>(x: T): T => ({ ...x, skuId: x.skuId === null ? null : (skuCode.get(x.skuId) ?? x.skuId) });
  const h = await hydrate(t, { offsetMs: 0, cache: noSeriesCache, keepRetiredLegacyClaims: true });
  say(`live hydrated in ${(h.ms / 1000).toFixed(1)} s: ${h.world.claims.length} claims (${h.world.claims.filter((c) => c.deduction).length} deductions), ${h.world.settlements.length} settlements (${h.world.settlements.filter((s) => s.postingSet).length} posting sets); warnings ${h.warnings.length}`);
  const ids: KfIdMap = h.ids;
  let before: World = structuredClone(h.world);
  let writes = 0;
  const want = (id: string) => !ONLY || ONLY.includes(id);

  // 1. The deductions (D53): created as new items with the legacy business ids; lines and documents updated in place.
  const deductions = seed.claims.filter((c) => c.deduction !== undefined && want(c.id));
  say(`S3 deductions: ${deductions.length}`);
  const linesFor = (base: World, lines: World["claimLines"]) => [...base.claimLines.filter((l) => !lines.some((x) => x.id === l.id)), ...lines.map((l) => {
    const live = base.claimLines.find((x) => x.id === l.id);
    return coded(live === undefined ? structuredClone(l) : { ...live, match: structuredClone(l.match), promotionLineIds: [...l.promotionLineIds], promotionId: l.promotionId });
  })];
  for (const c of deductions) {
    const d = c.deduction as NonNullable<typeof c.deduction>;
    const lines = seed.claimLines.filter((l) => l.claimId === c.id);
    const live = before.claims.find((x) => x.id === c.id);
    if (live?.deduction !== undefined) {
      // A deduction already live is skipped only when it already stands where S3 puts it (its stage and its lines' match);
      // one a failed run left short of its stage is walked on from where it is and its lines updated in place: nothing
      // is created again (items are never deleted, so a re-created one would be a duplicate).
      const short = s3DeductionGap(before, live, c, lines);
      if (short === null) { say(`  ${c.id}: already a deduction live at ${d.stageCode}, skipped`); continue; }
      if (!APPLY) { say(`  would resume ${c.id}: ${short}; walk it on to ${d.stageCode} and update ${lines.length} line(s) in place`); continue; }
      const after: World = { ...before, claims: before.claims.map((x) => (x.id === c.id ? structuredClone(c) : x)), claimLines: linesFor(before, lines) };
      writes += await step(t, ids, `${c.id} resumed (${short}) → ${d.stageCode}`, before, after, ["claims", "claimLines"]);
      before = after;
      continue;
    }
    if (!APPLY) { say(`  would create deduction ${c.id} (${d.channel}) and walk it to ${d.stageCode}; update ${lines.length} line(s) and its claim document in place`); continue; }
    before = { ...before, claims: before.claims.filter((x) => x.id !== c.id) };
    ids.byBusinessId.claim.delete(c.id);
    const after: World = { ...before, claims: [...before.claims, structuredClone(c)], claimLines: linesFor(before, lines) };
    writes += await step(t, ids, `${c.id} → ${d.stageCode}`, before, after, ["claims", "claimLines"]);
    before = after;
  }

  // 2. The settlements as posting sets (D54, D67): S3's posting set on each row, its documents as PG Posting Line rows.
  const sets = seed.settlements.filter((s) => s.postingSet !== undefined && want(s.postingSet.activityId));
  const missing = sets.filter((s) => !before.settlements.some((x) => x.id === s.id)).map((s) => s.id);
  if (missing.length) throw new Error(`settlements not in Kissflow: ${missing.join(", ")}`);
  const changedSets = sets.filter((s) => JSON.stringify(before.settlements.find((x) => x.id === s.id)?.postingSet) !== JSON.stringify(s.postingSet));
  say(`S3 posting sets: ${sets.length} (${changedSets.length} to write)`);
  if (APPLY && changedSets.length > 0) {
    const after: World = { ...before, settlements: before.settlements.map((x) => { const s = changedSets.find((y) => y.id === x.id); return s === undefined ? x : { ...x, postingSet: structuredClone(s.postingSet) }; }) };
    writes += await step(t, ids, "posting sets", before, after, ["settlements"]);
    before = after;
  } else for (const s of changedSets) say(`  would write ${s.id}: ${s.postingSet?.activityId} R${s.postingSet?.round} A${s.postingSet?.attempt} ${s.postingSet?.parkStatus}, ${s.postingSet?.lines.length} posting line(s)`);

  // 3. The dispute routes (D59) on the existing cards.
  const routed = seed.disputes.filter((d) => d.route !== undefined && JSON.stringify(before.disputes.find((x) => x.id === d.id)?.route) !== JSON.stringify(d.route));
  say(`S3 dispute routes: ${routed.length} to write`);
  if (APPLY && routed.length > 0) {
    const after: World = { ...before, disputes: before.disputes.map((x) => { const d = routed.find((y) => y.id === x.id); return d === undefined ? x : { ...x, route: structuredClone(d.route) }; }) };
    writes += await step(t, ids, "dispute routes", before, after, ["disputes"]);
    before = after;
  } else for (const d of routed) say(`  would route ${d.id} → ${d.route?.routeTo} (${d.route?.ownerNote})`);

  // 4. The Settler's overnight runs read as line clearance (D55, T3.5 gate): the actions, the lines touched, the undo
  //    (reopen the cleared lines) and the note the seed carries; the run's other fields stay what Kissflow holds.
  const RUN_FIELDS = ["actions", "recordsTouched", "undo", "note"] as const;
  const runPart = (r: World["agentRuns"][number] | undefined) => JSON.stringify(r === undefined ? null : RUN_FIELDS.map((k) => r[k]));
  const reworded = seed.agentRuns.filter((r) => r.agent === "straight_through_settler" && before.agentRuns.some((x) => x.id === r.id) && runPart(before.agentRuns.find((x) => x.id === r.id)) !== runPart(r));
  say(`S3 Settler runs to re-word (D55): ${reworded.length}`);
  if (APPLY && reworded.length > 0) {
    const after: World = { ...before, agentRuns: before.agentRuns.map((x) => { const r = reworded.find((y) => y.id === x.id); return r === undefined ? x : { ...x, actions: [...r.actions], recordsTouched: structuredClone(r.recordsTouched), undo: structuredClone(r.undo), note: r.note }; }) };
    writes += await step(t, ids, "Settler runs", before, after, ["agentRuns"]);
    before = after;
  } else for (const r of reworded) say(`  would re-word ${r.id}: "${r.note}" (undo ${r.undo?.kind ?? "none"})`);

  // 5. The activities S3 changed (PRM-2026-0145 to finance review) and the line claims S3 added.
  const s2Of = new Map(s2.promotions.map((p) => [p.id, JSON.stringify(p)] as const));
  const s2Lines = new Map(s2.promotionLines.map((l) => [l.id, JSON.stringify(l)] as const));
  const acts = seed.promotions.filter((p) => p.tradeActivity !== undefined && want(p.id) && (s2Of.get(p.id) !== JSON.stringify(p) || seed.promotionLines.some((l) => l.promotionId === p.id && s2Lines.get(l.id) !== JSON.stringify(l))));
  say(`S3 activities to update: ${acts.length}${acts.length ? ` (${acts.map((p) => `${p.id} ${p.tradeActivity?.stageCode}`).join(", ")})` : ""}`);
  for (const p of acts) {
    const live = before.promotions.find((x) => x.id === p.id);
    if (live === undefined) throw new Error(`${p.id} is not a trade activity live: seed-s2 first`);
    const lines = seed.promotionLines.filter((l) => l.promotionId === p.id).map(coded);
    const after: World = { ...before, promotions: before.promotions.map((x) => (x.id === p.id ? structuredClone(p) : x)), promotionLines: before.promotionLines.map((l) => lines.find((x) => x.id === l.id) ?? l) };
    if (!APPLY) { say(`  would update ${p.id} (${live.tradeActivity?.stageCode} → ${p.tradeActivity?.stageCode}) and its line claims`); continue; }
    writes += await step(t, ids, `${p.id} → ${p.tradeActivity?.stageCode}`, before, after, ["promotions", "promotionLines"]);
    before = after;
  }

  // 6. Controller note 1: one moving activity-log row at each stageEnteredAt (the reader has no stage-entered field), so
  //    live reads the stage ages Rehearsal holds. Close fix (regress-02, live-01, D114): one row per seeded level and
  //    principal decision too, so a resubmit keeps it on record and live reads its instant (the reader prefers the row
  //    to the Date stamp). Matched by item, action and time. New rows take ids above every PG Activity Log row, the
  //    [TEST] / [RETIRED] rows the read leaves out included (live-03: a kf:contract run's rows sit above the last
  //    non-test id).
  const key = (a: World["activity"][number]) => `${a.recordRef.id}|${a.action}|${Date.parse(a.at)}`;
  let have = new Set(before.activity.map(key));
  let floor = Math.max(h.activityIdFloor ?? 0, ...before.activity.map((a) => Number(/^ACT-(\d+)$/.exec(a.id)?.[1] ?? 0)));
  const DECISION = /^activity\.(l[1-4]_approved|principal_approved|principal_disputed)$/;
  for (const [what, pick] of [["stage-entry rows", (a: World["activity"][number]) => a.action === "activity.stage_entered"], ["decision rows", (a: World["activity"][number]) => DECISION.test(a.action)]] as const) {
    const entries = seed.activity.filter((a) => pick(a) && want(a.recordRef.id) && !have.has(key(a)));
    say(`S3 ${what}: ${entries.length} to write`);
    if (APPLY && entries.length > 0) {
      const rows = entries.map((a) => ({ ...structuredClone(a), id: `ACT-${String(++floor).padStart(4, "0")}` }));
      const after: World = { ...before, activity: [...before.activity, ...rows] };
      writes += await step(t, ids, what, before, after, ["activity"]);
      before = after;
      have = new Set(before.activity.map(key));
    } else for (const a of entries) say(`  would log ${a.recordRef.id} ${a.at}: "${a.summary}"`);
  }
  return writes;
}

/**
 * Seed slice S4 live (D124): the two claim-loop deductions (created and walked to the sales unit claim or Close, their
 * lines and claim documents created), then the four change requests. Nothing existing changes. Returns the writes made.
 */
async function seedS4(t: KfTransport): Promise<number> {
  const seed = buildSeedWorld();
  const skuCode = new Map(seed.skus.map((s) => [s.id, s.code] as const));
  const h = await hydrate(t, { offsetMs: 0, cache: noSeriesCache });
  say(`live hydrated in ${(h.ms / 1000).toFixed(1)} s: ${h.world.claims.filter((c) => c.deduction).length} deductions, ${h.world.changeRequests.length} change requests; warnings ${h.warnings.length}`);
  const ids: KfIdMap = h.ids;
  let before: World = structuredClone(h.world);
  let writes = 0;
  for (const id of S4_DEDUCTION_IDS) {
    const c = seed.claims.find((x) => x.id === id) as World["claims"][number];
    const d = c.deduction as NonNullable<typeof c.deduction>;
    const live = before.claims.find((x) => x.id === id);
    if (live?.deduction !== undefined) {
      if (live.deduction.stageCode !== d.stageCode) throw new Error(`${id} is live at ${live.deduction.stageCode}, not ${d.stageCode}: look at it before re-running`);
      say(`  ${id}: already live at ${d.stageCode}, skipped`);
      continue;
    }
    const lines = seed.claimLines.filter((l) => l.claimId === id).map((l) => ({ ...structuredClone(l), skuId: l.skuId === null ? null : (skuCode.get(l.skuId) ?? l.skuId) }));
    if (!APPLY) { say(`  would create deduction ${id} (${d.channel}, ${formatAed(d.statementAmount)}) with ${lines.length} line(s) and walk it to ${d.stageCode}: claimers ${d.claimerIds.join(", ")}${d.claim ? `; claim ${formatAed(d.claim.amount)} to ${d.claim.activityId}` : ""}`); continue; }
    const after: World = { ...before, claims: [...before.claims, structuredClone(c)], claimLines: [...before.claimLines.filter((l) => !lines.some((x) => x.id === l.id)), ...lines] };
    writes += await step(t, ids, `${id} → ${d.stageCode}`, before, after, ["claims", "claimLines"]);
    before = after;
  }
  const crs = seed.changeRequests.filter((r) => (S4_CHANGE_IDS as readonly string[]).includes(r.id));
  for (const r of crs) {
    if (before.changeRequests.some((x) => x.id === r.id)) { say(`  ${r.id}: already live, skipped`); continue; }
    if (!before.promotions.some((p) => p.id === r.targetActivityId)) throw new Error(`${r.targetActivityId} is not live: seed-s2 and seed-s3 first`);
    if (!APPLY) { say(`  would create ${r.id} (${r.changeType}, ${r.targetActivityId}, ${r.stageCode === "CHG.DONE" ? `submitted, ${r.applyMode?.toUpperCase()}` : "draft"})`); continue; }
    const after: World = { ...before, changeRequests: [...before.changeRequests, structuredClone(r)] };
    writes += await step(t, ids, `${r.id} ${r.changeType} → ${r.stageCode === "CHG.DONE" ? "Completed" : "Request (draft)"}`, before, after, ["changeRequests"]);
    before = after;
  }
  return writes;
}

/**
 * Seed slice S5 live (Phase 5), idempotent: the catalogue, then each agreement (its terms and annexure ride on it), then
 * each settlement with its accruals and posting sets in one write (the writer creates parents first: the posting set, the
 * settlement, its accruals). A record already live is skipped when it stands where S5 puts it; otherwise the run stops.
 */
async function seedS5(t: KfTransport): Promise<number> {
  const seed = buildSeedWorld();
  const h = await hydrate(t, { offsetMs: 0, cache: noSeriesCache });
  say(`live hydrated in ${(h.ms / 1000).toFixed(1)} s: ${h.world.agreementElements.length} elements, ${h.world.agreements.length} agreements, ${h.world.rebateAccruals.length} accruals, ${h.world.rebateSettlements.length} rebate settlements; warnings ${h.warnings.length}`);
  const ids: KfIdMap = h.ids;
  let before: World = structuredClone(h.world);
  let writes = 0;
  const missing = seed.agreementElements.filter((e) => !before.agreementElements.some((x) => x.id === e.id));
  if (missing.length === 0) say("  elements: all live, skipped");
  else if (!APPLY) say(`  would create ${missing.length} PG Agreement Element rows (${missing.map((e) => e.code).join(", ")})`);
  else {
    const after: World = { ...before, agreementElements: [...before.agreementElements, ...structuredClone(missing)] };
    writes += await step(t, ids, `${missing.length} elements`, before, after, ["agreementElements"]);
    before = after;
  }
  for (const a of seed.agreements) {
    const live = before.agreements.find((x) => x.id === a.id);
    if (live !== undefined) {
      if (live.stageCode !== a.stageCode) throw new Error(`${a.id} is live at ${live.stageCode}, not ${a.stageCode}: look at it before re-running`);
      say(`  ${a.id}: already live at ${a.stageCode}, skipped`);
      continue;
    }
    if (!APPLY) { say(`  would create ${a.id} (${a.terms.length} terms, ${a.annexure.length} annexure rows) and walk it to ${a.stageCode}`); continue; }
    const after: World = { ...before, agreements: [...before.agreements, structuredClone(a)] };
    writes += await step(t, ids, `${a.id} → ${a.stageCode}`, before, after, ["agreements"]);
    before = after;
  }
  for (const x of seed.rebateSettlements) {
    const live = before.rebateSettlements.find((y) => y.id === x.id);
    if (live !== undefined) {
      if (live.stageCode !== x.stageCode) throw new Error(`${x.id} is live at ${live.stageCode}, not ${x.stageCode}: look at it before re-running`);
      say(`  ${x.id}: already live at ${x.stageCode}, skipped`);
      continue;
    }
    const rows = seed.rebateAccruals.filter((r) => r.settlementId === x.id);
    if (!before.agreements.some((a) => a.id === x.agreementId)) throw new Error(`${x.agreementId} is not live: its settlement ${x.id} waits`);
    if (!APPLY) { say(`  would create ${x.id} (${x.periodKey}, ${formatAed(x.totalGross)}, ${rows.length} accruals, ${x.postingSets.length} posting set) and walk it to ${x.stageCode}`); continue; }
    const after: World = { ...before, rebateSettlements: [...before.rebateSettlements, structuredClone(x)], rebateAccruals: [...before.rebateAccruals.filter((r) => !rows.some((y) => y.id === r.id)), ...structuredClone(rows)] };
    writes += await step(t, ids, `${x.id} ${x.periodKey} → ${x.stageCode}`, before, after, ["rebateSettlements", "rebateAccruals"]);
    before = after;
  }
  return writes;
}

/**
 * Where a live deduction falls short of S3 (null when it stands where S3 puts it): its stage code, then each line's match
 * (status, the line it duplicates, the activity lines it claims against). A run that failed partway leaves exactly this.
 */
function s3DeductionGap(live: World, c: World["claims"][number], seedClaim: World["claims"][number], seedLines: World["claimLines"]): string | null {
  const want = seedClaim.deduction?.stageCode;
  if (c.deduction?.stageCode !== want) return `live at ${c.deduction?.stageCode ?? "?"}, not ${want ?? "?"}`;
  const key = (l: World["claimLines"][number] | undefined) => JSON.stringify(l === undefined ? null : [l.match?.matchStatus ?? null, l.match?.duplicateOfLineId ?? null, [...l.promotionLineIds].sort()]);
  const off = seedLines.filter((l) => key(live.claimLines.find((x) => x.id === l.id)) !== key(l)).map((l) => l.id);
  return off.length === 0 ? null : `line match differs on ${off.join(", ")}`;
}

/**
 * The simulated Kissflow as the live app will stand before seed-s3: slice S2 (the trade activities, the legacy claims,
 * settlements and disputes) on the published graphs, the open legacy claims already rejected "[RETIRED] rebase phase 3"
 * (retire-claims runs on the legacy claim graph, before the PG Deduction graph replaces it).
 */
function fakeLiveS2(failWhen?: FakeOptions["failWhen"]): FakeKissflow {
  const fake = createFakeKissflow({ d22Applied: true, ...(failWhen !== undefined ? { failWhen } : {}) });
  const s2 = buildS2World();
  // The live Settler runs were seeded before D55 re-worded them (1f5eb9f): all ten, the overnight runs and the four whose
  // rounds posted before the rebase, still say "Settled …" with a reverse-settlement undo (live-02).
  for (const r of s2.agentRuns.filter((x) => x.agent === "straight_through_settler")) {
    const st = s2.settlements.find((x) => x.claimId === r.inputs.claimId && x.approvedBy.kind === "agent");
    if (st === undefined) continue;
    Object.assign(r, {
      actions: [`Settled ${st.allocations.length} lines`, `Drafted credit note ${st.creditNoteId}`, "Queued the ERP posting"],
      recordsTouched: [...st.allocations.map((a) => ({ kind: "claimLine", id: a.lineId })), { kind: "settlement", id: st.id }, { kind: "creditNote", id: st.creditNoteId }],
      undo: { kind: "reverse_settlement", target: { kind: "settlement", id: st.id } },
      note: `Settled ${formatAed(st.amount)} straight through`
    });
  }
  fake.seedWorld(s2);
  // Earlier kf:contract runs left [TEST] PG Activity Log rows above the last non-test id (live-03): the rows seed-s3 adds
  // must take ids above them, which the read (without [TEST] rows) does not show.
  const top = Math.max(...s2.activity.map((a) => Number(/^ACT-(\d+)$/.exec(a.id)?.[1] ?? 0)));
  fake.seedRows({ [FLOWS.activityLog.id]: Array.from({ length: 15 }, (_, i) => ({ _id: `test-log-${i + 1}`, Log_Title: `ACT-${String(top + 1 + i).padStart(4, "0")} · Logged a notice: [TEST] Contract notice ${i + 1}` })) });
  const snap = fake.snapshot();
  for (const it of snap.items) if (it.flow === "claim" && it.status === "InProgress") Object.assign(it, { status: "Rejected", notes: [{ Note: NOTE3, Type: "reject" }] });
  fake.restore(snap);
  return fake;
}

/** What a first seed-s3 run that failed on the Matching submit leaves: the deduction created at Intake, its lines unmatched. */
async function leaveStuck(fake: FakeKissflow, id: string): Promise<void> {
  const seed = buildSeedWorld();
  const skuCode = new Map(seed.skus.map((s) => [s.id, s.code] as const));
  const c = structuredClone(seed.claims.find((x) => x.id === id) as World["claims"][number]);
  const d = c.deduction as NonNullable<typeof c.deduction>;
  c.deduction = { ...d, stageCode: "DED.INTAKE", linkedActivityIds: [], linkedAt: null, proposedActivityId: null, classification: null, closeOutcome: null, matchedAmount: 0, duplicateAmount: 0, unmatchedAmount: d.statementAmount, linkStatus: undefined, linkedById: null, matchNote: null, closeNote: null, closedAt: null, pendingLink: null };
  c.promotionId = null;
  const h = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache, keepRetiredLegacyClaims: true });
  const before = { ...h.world, claims: h.world.claims.filter((x) => x.id !== id) };
  h.ids.byBusinessId.claim.delete(id);
  const lines = seed.claimLines.filter((l) => l.claimId === id).map((l) => {
    const live = before.claimLines.find((x) => x.id === l.id);
    const base = live ?? structuredClone(l);
    return { ...base, skuId: base.skuId === null ? null : (skuCode.get(base.skuId) ?? base.skuId), promotionId: null, match: { ...(l.match ?? { invoiceNo: l.retailerRef, brandId: null, decidedBy: null, decidedAt: null }), matchStatus: "unmatched" as const, matchReason: "Not matched yet.", duplicateOfLineId: null } };
  });
  const after: World = { ...before, claims: [...before.claims, c], claimLines: [...before.claimLines.filter((l) => !lines.some((x) => x.id === l.id)), ...lines] };
  await persistChange({ transport: fake, ids: h.ids, offsetMs: 0 }, before, after, ["claims", "claimLines"]);
}

// The simulated Kissflow as the live app stands before seed-s2: the legacy items (no trade activity) and their lines.
function fakeLive(): KfTransport {
  const fake = createFakeKissflow({ d22Applied: true });
  const w = buildSeedWorld();
  fake.seedWorld({ ...w, promotions: w.promotions.map((p) => { const { tradeActivity: _t, ...legacy } = p; return legacy as Promotion; }) });
  return fake;
}

async function main(): Promise<number> {
  if (!["plan", "retire", "seed-s2", "retire-claims", "seed-s3", "seed-s4", "seed-s5"].includes(CMD)) {
    console.error("usage: npm run kf:rebase -- plan | retire [--apply] | seed-s2 [--apply] [--only PRM-…] | retire-claims [--apply] | seed-s3 [--apply] [--only …] [--gap ms] [--fake] | seed-s4 [--apply] [--fake] | seed-s5 [--apply] [--fake]");
    return 2;
  }
  if (FAKE) {
    if (CMD === "seed-s2") {
      say(`seed-s2 ${APPLY ? "(APPLY)" : "(dry run)"} against the simulated Kissflow`);
      try { await seedS2(fakeLive()); return 0; } catch (e) { console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`); return 1; }
    }
    if (CMD === "seed-s3") {
      say(`seed-s3 ${APPLY ? "(APPLY)" : "(dry run)"} against the simulated Kissflow (S2 live state, open legacy claims retired)`);
      try {
        const fake = fakeLiveS2();
        const first = await seedS3(fake);
        if (!APPLY) return 0;
        const calls = fake.calls.length;
        say("second run (idempotency):");
        const second = await seedS3(fake);
        const wrote = fake.calls.slice(calls).filter((c) => c.method !== "GET" && !/\/allitems\/list|\/myitems\//.test(c.path)).length;
        const h = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
        const integrity = integrityErrors(h.world);
        const sc = h.world.claims.find((c) => c.id === "DN-PG-2291");
        const fin = h.world.promotions.find((p) => p.id === "PRM-2026-0145")?.tradeActivity;
        say(`first run: ${first} write step(s); second run: ${second} write step(s), ${wrote} write call(s)`);
        const reworded = h.world.agentRuns.filter((r) => r.agent === "straight_through_settler" && r.undo?.kind === "reopen_line").length;
        // Controller note 1: the stage ages live reads equal Rehearsal's.
        const seedWorld = buildSeedWorld();
        const ageDrift = seedWorld.promotions.filter((p) => p.tradeActivity !== undefined).filter((p) => h.world.promotions.find((x) => x.id === p.id)?.tradeActivity?.stageEnteredAt !== p.tradeActivity?.stageEnteredAt && p.tradeActivity?.stageEnteredAt !== null).map((p) => p.id);
        say(`stageEnteredAt read back = Rehearsal on every activity that has one: ${ageDrift.length === 0 ? "yes" : `no (${ageDrift.join(", ")})`}`);
        if (ageDrift.length > 0) throw new Error(`stageEnteredAt reads differently live: ${ageDrift.join(", ")}`);
        // Close fix (regress-02, live-01): the decisions of record read back at Rehearsal's instants (their rows).
        const dec = (p: Promotion, w: World) => JSON.stringify(approvalDecisionsOfRecord(p, w).map((d) => [d.step, d.level, d.outcome, d.by?.kind === "human" ? d.by.personId : null, Date.parse(d.at)]));
        const decDrift = seedWorld.promotions.filter((p) => p.tradeActivity !== undefined).filter((p) => { const q = h.world.promotions.find((x) => x.id === p.id); return q === undefined || dec(p, seedWorld) !== dec(q, h.world); }).map((p) => p.id);
        say(`decisions of record read back = Rehearsal (instants): ${decDrift.length === 0 ? "yes" : `no (${decDrift.join(", ")})`}`);
        if (decDrift.length > 0) throw new Error(`decisions of record read differently live: ${decDrift.join(", ")}`);
        // live-03: no ACT id is used twice over every PG Activity Log row, the [TEST] rows included.
        const titles = fake.rows("activityLog").map((r) => /ACT-\d+/.exec(String(r.Log_Title ?? ""))?.[0]).filter((x): x is string => x !== undefined);
        const dup = titles.filter((x, i) => titles.indexOf(x) !== i);
        say(`PG Activity Log ids unique, [TEST] rows included: ${dup.length === 0 ? `yes (${titles.length} rows)` : `no (${dup.slice(0, 5).join(", ")})`}`);
        if (dup.length > 0) throw new Error(`activity ids used twice: ${dup.slice(0, 5).join(", ")}`);
        say(`read back: ${reworded} Settler runs read as line clearance (D55); ${h.world.claims.filter((c) => c.deduction).length} deductions, ${h.world.settlements.filter((s) => s.postingSet).length} posting sets, ${h.world.disputes.filter((d) => d.route).length} routed disputes; DN-PG-2291 at ${sc?.deduction?.stageCode} (${sc?.deduction?.matchedAmount} matched, ${sc?.deduction?.duplicateAmount} duplicate); PRM-2026-0145 at ${fin?.stageCode} (Deduction ${fin?.deduction.deductionId}, Cofunding_Initial ${fin?.cofundingInitial}); integrity ${integrity.length}${integrity.length ? `: ${integrity.slice(0, 3).join("; ")}` : ""}; warnings ${h.warnings.length}`);
        if (second > 0 || wrote > 0) throw new Error("the second run wrote to Kissflow: seed-s3 is not idempotent");
        if (integrity.length > 0) throw new Error("the read-back world breaks integrity");
        // A first run that failed partway (fix-1, safety-3): SQ-DN-3290 created but left at Intake with its lines
        // unmatched. The re-run must walk it on to its stage, update its lines in place and create nothing; a third run
        // must write nothing.
        say("interrupted-run rehearsal: SQ-DN-3290 left at Intake, lines unmatched, by a first run that failed:");
        const stuck = fakeLiveS2();
        await leaveStuck(stuck, "SQ-DN-3290");
        // Items with its id (the retired legacy claim stays beside the deduction): the re-run must not add one.
        const count = (f: FakeKissflow) => f.rows("claim").filter((r) => r.Claim_Reference === "SQ-DN-3290").length;
        const stuckCount = count(stuck);
        const resumed = await seedS3(stuck);
        const afterResume = await hydrate(stuck, { offsetMs: 0, cache: noSeriesCache });
        const sq = afterResume.world.claims.find((c) => c.id === "SQ-DN-3290");
        const sqLines = afterResume.world.claimLines.filter((l) => l.claimId === "SQ-DN-3290").map((l) => l.match?.matchStatus);
        const calls2 = stuck.calls.length;
        const third = await seedS3(stuck);
        const wrote3 = stuck.calls.slice(calls2).filter((c) => c.method !== "GET" && !/\/allitems\/list|\/myitems\//.test(c.path)).length;
        say(`resumed run: ${resumed} write step(s); SQ-DN-3290 at ${sq?.deduction?.stageCode}, lines ${sqLines.join(", ")}, ${count(stuck)} item(s) with its id (${stuckCount} before the re-run); third run: ${third} write step(s), ${wrote3} write call(s)`);
        if (sq?.deduction?.stageCode !== "DED.DONE" || sqLines.some((x) => x !== "matched")) throw new Error("the re-run did not walk the stuck deduction on to its stage");
        if (count(stuck) !== stuckCount) throw new Error("the re-run created the stuck deduction again");
        if (third > 0 || wrote3 > 0) throw new Error("the run after the resume wrote to Kissflow");
        // live-04: the answer to a deduction's create is lost (a 502 that did not commit, the Cloudflare-fronted tenant).
        // The writer must not adopt the retired legacy claim with the same Claim_Reference: the run fails on the 502
        // itself, and a re-run creates the deduction.
        say("lost-create rehearsal: the third PG Claim create answers 502 and does not commit:");
        let creates = 0;
        const lost = fakeLiveS2((c) => (c.method === "POST" && c.path.split("?")[0]?.split("/").filter(Boolean).length === 4 && c.path.includes(`/${FLOWS.claim.id}`) && ++creates === 3 ? { status: 502, message: "Bad gateway (simulated)" } : undefined));
        let failed = "";
        try { await seedS3(lost); } catch (e) { failed = e instanceof Error ? e.message : String(e); }
        say(`  first run: ${failed === "" ? "no failure" : `failed: ${failed.slice(0, 160)}`}`);
        if (failed === "" || /read back different values|created at Intake/.test(failed)) throw new Error("the lost create was not refused cleanly (the writer adopted another item)");
        const healed = await seedS3(lost);
        const hl = await hydrate(lost, { offsetMs: 0, cache: noSeriesCache });
        const lostIntegrity = integrityErrors(hl.world);
        say(`  re-run: ${healed} write step(s); ${hl.world.claims.filter((c) => c.deduction).length} deductions; integrity ${lostIntegrity.length}`);
        if (hl.world.claims.filter((c) => c.deduction).length !== 12 || lostIntegrity.length > 0) throw new Error("the re-run after a lost create did not heal");
        return 0;
      } catch (e) {
        console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
        return 1;
      }
    }
    if (CMD === "seed-s4") {
      say(`seed-s4 ${APPLY ? "(APPLY)" : "(dry run)"} against the simulated Kissflow (the S3 world live, Phase 4 flows published)`);
      try {
        const fake = createFakeKissflow({ d22Applied: true });
        fake.seedWorld(buildS3World());
        const first = await seedS4(fake);
        if (!APPLY) return 0;
        const calls = fake.calls.length;
        say("second run (idempotency):");
        const second = await seedS4(fake);
        const wrote = fake.calls.slice(calls).filter((c) => c.method !== "GET" && !/\/allitems\/list|\/myitems\//.test(c.path)).length;
        const h = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
        const integrity = integrityErrors(h.world);
        const seed = buildSeedWorld();
        say(`first run: ${first} write step(s); second run: ${second} write step(s), ${wrote} write call(s)`);
        const ded = S4_DEDUCTION_IDS.map((id) => { const d = h.world.claims.find((c) => c.id === id)?.deduction; return `${id} at ${d?.stageCode} (${d?.classification}, claimed ${d?.claimedAmount}, claimers ${d?.claimerIds.join("/")})`; });
        const crs = h.world.changeRequests.map((r) => `${r.id} ${r.changeType} ${r.stageCode} ${r.applyMode ?? "draft"}`);
        say(`read back: ${ded.join("; ")}; change requests: ${crs.join(", ")}; integrity ${integrity.length}${integrity.length ? `: ${integrity.slice(0, 3).join("; ")}` : ""}; warnings ${h.warnings.length}`);
        const same = (k: "stageCode" | "classification" | "claimedAmount") => S4_DEDUCTION_IDS.every((id) => h.world.claims.find((c) => c.id === id)?.deduction?.[k] === seed.claims.find((c) => c.id === id)?.deduction?.[k]);
        const crSame = seed.changeRequests.every((r) => { const x = h.world.changeRequests.find((y) => y.id === r.id); return x !== undefined && x.stageCode === r.stageCode && x.applyMode === r.applyMode && x.cancelPhase === r.cancelPhase && x.revisionScope === r.revisionScope && x.targetActivityId === r.targetActivityId; });
        if (second > 0 || wrote > 0) throw new Error("the second run wrote to Kissflow: seed-s4 is not idempotent");
        if (integrity.length > 0) throw new Error("the read-back world breaks integrity");
        if (!same("stageCode") || !same("classification") || !same("claimedAmount") || !crSame) throw new Error("the read-back S4 records differ from the seed");
        return 0;
      } catch (e) {
        console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
        return 1;
      }
    }
    if (CMD === "seed-s5") {
      say(`seed-s5 ${APPLY ? "(APPLY)" : "(dry run)"} against the simulated Kissflow (the S4 world live, Phase 5 flows published)`);
      try {
        const fake = createFakeKissflow({ d22Applied: true });
        fake.seedWorld(buildS4World());
        const first = await seedS5(fake);
        if (!APPLY) return 0;
        const calls = fake.calls.length;
        say("second run (idempotency):");
        const second = await seedS5(fake);
        const wrote = fake.calls.slice(calls).filter((c) => c.method !== "GET" && !/\/allitems\/list|\/myitems\//.test(c.path)).length;
        const h = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
        const integrity = integrityErrors(h.world);
        const seed = buildSeedWorld();
        say(`first run: ${first} write step(s); second run: ${second} write step(s), ${wrote} write call(s)`);
        const agr = h.world.agreements.map((a) => `${a.id} at ${a.stageCode} (${a.terms.length} terms, ${a.annexure.length} annexure, L1 ${a.levels[0]?.approverIds.join("/")}${a.levels[0]?.approvedById ? " approved" : ""}, L2 ${a.levels[1]?.approverIds.join("/")}${a.levels[1]?.approvedById ? " approved" : ""})`);
        const reb = h.world.rebateSettlements.map((x) => `${x.id} ${x.periodKey} ${x.stageCode} ${formatAed(x.totalGross)} [${x.postingSets.map((p) => p.parkStatus).join(", ") || "no set"}]`);
        say(`read back: ${h.world.agreementElements.length} elements; ${agr.join("; ")}; ${h.world.rebateAccruals.length} accruals; ${reb.join("; ")}; integrity ${integrity.length}${integrity.length ? `: ${integrity.slice(0, 3).join("; ")}` : ""}; warnings ${h.warnings.length}`);
        const sameAgr = seed.agreements.every((a) => { const x = h.world.agreements.find((y) => y.id === a.id); return x !== undefined && x.stageCode === a.stageCode && x.terms.length === a.terms.length && x.annexure.length === a.annexure.length && JSON.stringify(x.levels.map((l) => [l.approverIds, l.approvedById])) === JSON.stringify(a.levels.map((l) => [l.approverIds, l.approvedById])) && x.principalApprovalRequired === a.principalApprovalRequired && x.comboKey === a.comboKey && JSON.stringify(x.terms.map((t) => [t.id, t.slabFrom, t.slabTo, t.ratePct, t.fixedAnnualAmount, t.fundedBy, t.nextAccrualDate])) === JSON.stringify(a.terms.map((t) => [t.id, t.slabFrom, t.slabTo, t.ratePct, t.fixedAnnualAmount, t.fundedBy, t.nextAccrualDate])); });
        const sameAcr = seed.rebateAccruals.every((r) => { const x = h.world.rebateAccruals.find((y) => y.id === r.id); return x !== undefined && x.accrualKey === r.accrualKey && x.amountGross === r.amountGross && x.status === r.status && x.settlementId === r.settlementId; });
        const sameReb = seed.rebateSettlements.every((r) => { const x = h.world.rebateSettlements.find((y) => y.id === r.id); return x !== undefined && x.stageCode === r.stageCode && x.totalGross === r.totalGross && JSON.stringify(x.accrualIds) === JSON.stringify(r.accrualIds) && JSON.stringify(x.postingSets.map((p) => [p.id, p.parkStatus, p.erpDocNumbers, p.lines.length])) === JSON.stringify(r.postingSets.map((p) => [p.id, p.parkStatus, p.erpDocNumbers, p.lines.length])); });
        say(`read back equal to the seed: agreements ${sameAgr ? "yes" : "no"}, accruals ${sameAcr ? "yes" : "no"}, settlements ${sameReb ? "yes" : "no"}`);
        if (second > 0 || wrote > 0) throw new Error("the second run wrote to Kissflow: seed-s5 is not idempotent");
        if (integrity.length > 0) throw new Error("the read-back world breaks integrity");
        if (!sameAgr || !sameAcr || !sameReb || h.world.agreementElements.length !== seed.agreementElements.length) throw new Error("the read-back S5 records differ from the seed");
        return 0;
      } catch (e) {
        console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
        return 1;
      }
    }
    console.error("--fake rehearses seed-s2, seed-s3, seed-s4 and seed-s5 (retire-claims runs on the legacy claim graph, which the simulated Kissflow no longer has)");
    return 2;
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
    if (CMD === "retire-claims" || CMD === "plan") await retireClaims(t);
    if (CMD === "seed-s3" || CMD === "plan") await seedS3(t);
    if (CMD === "seed-s4") await seedS4(t);
    if (CMD === "seed-s5") await seedS5(t);
    return 0;
  } catch (e) {
    console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  } finally {
    await server.close();
  }
}
process.exit(await main());
