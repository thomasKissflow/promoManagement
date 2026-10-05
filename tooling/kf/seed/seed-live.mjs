#!/usr/bin/env node
// Phase 5 seeding, step 4 (LIVE): runs/promotion-governance/seed/payloads/*.json → Promotion_Management_POC_A00.
//
// usage
//   node tooling/kf/seed/seed-live.mjs --offline            plan from the payloads + ledger only (no network)
//   node tooling/kf/seed/seed-live.mjs                      DRY RUN (default): preconditions + live counts, read-only
//   node tooling/kf/seed/seed-live.mjs --apply              write, walk, then read back; report → seed/live-report.json
//   options
//     --only <list>      flows to include: names ("PG Brand"), payload numbers ("08") or flow ids, comma-separated
//     --ids <list>       "Flow:seedId" entries restrict THAT flow to those rows (other selected flows take every row)
//     --limit <n>        at most n rows per flow
//     --phase <p>        create | walk | verify | all (default all)
//     --gap <ms>         spacing between request starts (default 3000; the tenant sits behind Cloudflare)
//     --sample <n>       rows per dataform flow whose field values are read back (default 5; processes: every item)
//     --update           dataform rows that already exist (ledger or adopted): write the payload fields that are BLANK
//                        on the live row (fields added to a flow after it was seeded, e.g. the rebase T1.1 master
//                        fields). A field whose live value differs is left as it is and reported, unless --overwrite
//                        names it. Never clears a field, never deletes a row.
//     --overwrite <list> "Flow.Field" entries --update may also change when the live value differs (comma-separated)
//     --retry-pending    re-create a process item or board card whose create was sent but never confirmed (after
//                        the runner found no match for it in myitems / the board list)
//     --ledger <file>    default seed/live-ledger.json    --report <file>  default seed/live-report.json
//
// What it does (SEEDING-PLAN.md "Live run"):
//   Phase A (create), in payload order — masters, then parents, then children:
//     dataform  pre-read the flow (allitems/list, pages of 200) and adopt rows that already exist by business key,
//               then batch-create the rest (POST …/batch, 50 rows a call, sequential), ids from the echo
//     process   create at the StartEvent with its StartEvent fields, then submit the StartEvent when the item goes on
//     board     create the card (list pre-read by key first)
//   Phase B (walk): each process item is walked to its target step as the API user (a member of every role): at each
//     step the fields whose section is Editable there are written (assignee update route), then the step is submitted;
//     at the target step the fields are written and the item stops. Board cards are moved along their designed path.
//     A reject target is written, then rejected with POST …/{item}/{aiid}/reject {Comment} (verified on a [TEST] item,
//     probe q11-reject). An item that cannot reach its target (a refused write, submit or reject, an unexpected step)
//     is LEFT WHERE IT IS and reported. Nothing is ever deleted.
//   Phase C (verify): per flow the live count against the ledger, then field values of a sample (every process item
//     and card): references by _id, numbers ±0.01, instants by time value, Selects by exact string.
// Idempotent and resumable: the ledger (business id → Kissflow item id, plus each item's walk progress) is saved after
// every write; a re-run adopts, skips or resumes. A write that answered 5xx may have committed, so it is never replayed
// blindly: the flow is re-read and matched by key first. Stops after 4 Cloudflare challenges in a row (exit 3) with
// the ledger saved: wait ~15 min and re-run the same command.
import { readFileSync, writeFileSync, existsSync, readdirSync, renameSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { client } from "../client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SEED = join(ROOT, "runs/promotion-governance/seed");
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const MODE = args.includes("--apply") ? "apply" : "dry-run";
const OFFLINE = args.includes("--offline");
if (OFFLINE && MODE === "apply") { console.error("--offline is for the dry run only"); process.exit(2); }
const PHASE = flag("--phase") || "all";
if (!["create", "walk", "verify", "all"].includes(PHASE)) { console.error("--phase create|walk|verify|all"); process.exit(2); }
const GAP_MS = Number(flag("--gap") || 3000), COOL_MS = 30000, MAX_CHALLENGES = 4;
const SAMPLE = Number(flag("--sample") || 5);
const LIMIT = flag("--limit") ? Number(flag("--limit")) : Infinity;
const RETRY_PENDING = args.includes("--retry-pending");
const UPDATE = args.includes("--update");
const OVERWRITE = new Set((flag("--overwrite") || "").split(",").map((s) => s.trim()).filter(Boolean));
if (OVERWRITE.size && !UPDATE) { console.error("--overwrite needs --update"); process.exit(2); }
const LEDGER = resolve(flag("--ledger") || join(SEED, "live-ledger.json"));
const REPORT = resolve(flag("--report") || join(SEED, "live-report.json"));
const ID_MAP = join(ROOT, "runs/current/apply-state/id-map.json");
const BATCH = 50, PAGE = 200;
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUOTA_WAIT_MS = Number(process.env.KF_QUOTA_WAIT_MS ?? 300_000);
const QUOTA_MAX_WAITS = Number(process.env.KF_QUOTA_MAX_WAITS ?? 30);
const quota = { waits: 0 };
const J = (x) => JSON.stringify(x);

// ── pacing (every request goes through global fetch) ─────────────────────────────────────────────────────────
class RateLimited extends Error {}
const pacing = { requests: 0, nonGet: 0, challenges: 0, consecutive: 0 }; // nonGet includes POST reads (allitems/list, myitems)
if (!OFFLINE) {
  const realFetch = globalThis.fetch;
  let nextStart = 0, chain = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    const slot = chain.then(async () => {
      if (pacing.consecutive >= MAX_CHALLENGES) throw new RateLimited(`Cloudflare challenge ${pacing.consecutive}x in a row`);
      const w = nextStart - Date.now(); if (w > 0) await sleep(w);
      nextStart = Date.now() + GAP_MS;
    });
    chain = slot.catch(() => {});
    await slot;
    pacing.requests++;
    if (init?.method && init.method !== "GET") pacing.nonGet++;
    const res = await realFetch(url, init);
    if (res.status === 429 && /just a moment|cloudflare/i.test(await res.clone().text().catch(() => ""))) {
      pacing.challenges++; pacing.consecutive++;
      nextStart = Math.max(nextStart, Date.now() + COOL_MS * pacing.consecutive);
      console.error(`   ! Cloudflare challenge (${pacing.consecutive}) — pausing ${(COOL_MS * pacing.consecutive) / 1000}s`);
    } else pacing.consecutive = 0;
    return res;
  };
}
const kf = OFFLINE ? null : client();
const APP = OFFLINE ? JSON.parse(readFileSync(ID_MAP, "utf8")).app : kf.app;
const Q = `?_application_id=${APP}`;
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
const errOf = (r) => ({ status: r?.status, type: r?.body?.type, message: String(r?.body?.en_message || r?.body?.message || (typeof r?.body === "string" ? r.body : "")).slice(0, 300), args: r?.body?.args && J(r.body.args).length < 800 ? r.body.args : undefined });
const call = async (method, path, body) => { const r = await kf.call(method, path, body); if (r.status === 429 && pacing.consecutive >= MAX_CHALLENGES) throw new RateLimited("rate limited"); return r; };

// ── inputs ───────────────────────────────────────────────────────────────────────────────────────────────────
const validation = JSON.parse(readFileSync(join(SEED, "validation.json"), "utf8"));
const idMap = JSON.parse(readFileSync(ID_MAP, "utf8"));
const payloads = readdirSync(join(SEED, "payloads")).filter((f) => /^\d\d-.*\.json$/.test(f)).sort().map((f) => ({ file: f, ...JSON.parse(readFileSync(join(SEED, "payloads", f), "utf8")) }));
const serverFlow = (p) => idMap.genToServer[p.flowId] || p.flowId;
const ONLY = flag("--only") ? flag("--only").split(",").map((s) => s.trim()).filter(Boolean) : null;
const selected = payloads.filter((p) => !ONLY || ONLY.some((o) => o === p.flow || o === p.file.slice(0, 2) || o === p.flowId || o === serverFlow(p)));
if (ONLY) { const unknown = ONLY.filter((o) => !payloads.some((p) => o === p.flow || o === p.file.slice(0, 2) || o === p.flowId || o === serverFlow(p))); if (unknown.length) { console.error(`--only: unknown flow(s) ${unknown.join(", ")}`); process.exit(2); } }
const IDS = {};
for (const e of (flag("--ids") || "").split(",").map((s) => s.trim()).filter(Boolean)) { const i = e.lastIndexOf(":"); if (i < 0) { console.error(`--ids entries are "Flow:seedId" (${e})`); process.exit(2); } (IDS[e.slice(0, i)] ||= new Set()).add(e.slice(i + 1)); }
const rowsOf = (p) => { let rs = p.rows; if (IDS[p.flow]) rs = rs.filter((r) => IDS[p.flow].has(r.seedId)); return rs.slice(0, LIMIT); };

// ── ledger ───────────────────────────────────────────────────────────────────────────────────────────────────
const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : { app: APP, createdAt: new Date().toISOString(), note: "business id (seed id) → Kissflow item id + walk progress; written by seed-live.mjs after every write. Never delete it: it is the seeding idempotency guard and Phase 6's id map.", flows: {} };
if (ledger.app !== APP) { console.error(`ledger ${LEDGER} is for app ${ledger.app}, not ${APP}`); process.exit(2); }
const L = (flow) => (ledger.flows[flow] ||= { flowId: null, rows: {} });
function saveLedger() {
  if (MODE !== "apply") return;
  ledger.updatedAt = new Date().toISOString();
  const tmp = LEDGER + ".tmp";
  writeFileSync(tmp, JSON.stringify(ledger, null, 1) + "\n");
  renameSync(tmp, LEDGER);
}
const idOf = (flow, seedId) => ledger.flows[flow]?.rows[seedId]?.id;

class Missing extends Error { constructor(ref) { super(`${ref.flow} "${ref.seedId}" is not seeded yet`); this.ref = ref; } }
function resolveVal(v) {
  if (v && typeof v === "object" && v.$ref) { const id = idOf(v.$ref.flow, v.$ref.seedId); if (!id) throw new Missing(v.$ref); return { _id: id }; }
  if (v && typeof v === "object" && v.$kfId) { const id = idOf(v.$kfId.flow, v.$kfId.seedId); if (!id) throw new Missing(v.$kfId); return id; }
  return v;
}
const resolveFields = (fields) => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, resolveVal(v)]));
function keyMatches(key, row, live) {
  return Object.entries(key).every(([k, v]) => {
    const lv = live?.[k];
    if (v && typeof v === "object" && (v.$ref || v.$kfId)) { const id = idOf((v.$ref || v.$kfId).flow, (v.$ref || v.$kfId).seedId); return id && (lv?._id ?? lv) === id; }
    return lv !== undefined && lv !== null && String(lv).trim() === String(v).trim();
  });
}

// ── report ───────────────────────────────────────────────────────────────────────────────────────────────────
const report = { mode: MODE + (OFFLINE ? " (offline)" : ""), phase: PHASE, update: UPDATE, overwrite: [...OVERWRITE], startedAt: new Date().toISOString(), app: APP, gap: GAP_MS, only: ONLY, ids: Object.fromEntries(Object.entries(IDS).map(([k, v]) => [k, [...v]])), limit: Number.isFinite(LIMIT) ? LIMIT : null, flows: {}, processes: [], boards: [], errors: [], ok: false };
const R = (p) => (report.flows[p.flow] ||= { flowId: serverFlow(p), family: p.family, selected: rowsOf(p).length, inLedgerBefore: Object.values(L(p.flow).rows).filter((x) => x.id).length, adopted: 0, created: 0, skippedDeps: [], failed: [] });
function saveReport() {
  report.finishedAt = new Date().toISOString();
  report.pacing = pacing;
  report.ledger = Object.fromEntries(Object.entries(ledger.flows).map(([f, x]) => [f, Object.values(x.rows).filter((r) => r.id).length]));
  if (MODE === "apply" || flag("--report")) writeFileSync(REPORT, JSON.stringify(report, null, 1) + "\n");
}

// ── Kissflow reads ───────────────────────────────────────────────────────────────────────────────────────────
async function readAllForm(F) {
  const out = [];
  for (let page = 1; ; page++) {
    const r = await call("POST", `/form/2/{acc}/${F}/allitems/list${Q}&page_size=${PAGE}&page_number=${page}`, {});
    if (r.status !== 200) throw new Error(`list ${F} page ${page}: ${J(errOf(r))}`);
    const d = rows(r.body);
    out.push(...d);
    if (d.length < PAGE) return out;
  }
}
async function readAllCases(C) {
  const out = [];
  for (let page = 1; ; page++) {
    const r = await call("GET", `/case/2/{acc}/${C}/list${Q}&page_size=${PAGE}&page_number=${page}`);
    if (r.status !== 200) throw new Error(`list ${C} page ${page}: ${J(errOf(r))}`);
    const d = rows(r.body);
    out.push(...d);
    if (d.length < PAGE) return out;
  }
}
async function scanMyItems(P) {
  const out = [];
  for (const view of ["draft", "inprogress", "completed", "rejected", "withdrawn"]) {
    for (let page = 1; page < 20; page++) {
      const r = await call("POST", `/process/2/{acc}/${P}/myitems/${view}?apply_preference=false&page_number=${page}&page_size=${PAGE}&_application_id=${APP}`, {});
      if (r.status !== 200) break;
      const d = rows(r.body); out.push(...d.map((x) => ({ ...x, _view: view })));
      if (d.length < PAGE) break;
    }
  }
  return out;
}
const ctxStep = (c) => c?._context_current_step ?? c?._context_activity_name ?? c?.Name;
async function itemState(P, id, aiid) {
  const r = await call("GET", `/process/2/{acc}/${P}/${id}/${aiid}${Q}&_response_type=full`);
  if (r.status !== 200) return { ok: false, err: errOf(r) };
  const d = r.body;
  const contexts = (Array.isArray(d?._current_context) ? d._current_context : []).map((c) => ({ step: ctxStep(c), aiid: c._context_activity_instance_id, node: c.NodeType }));
  return { ok: true, item: d, status: d?._status, step: d?._current_step, contexts };
}

// ── Phase A: dataforms ───────────────────────────────────────────────────────────────────────────────────────
async function createForms(p) {
  const rep = R(p), led = L(p.flow), F = serverFlow(p);
  led.flowId = F;
  const want = rowsOf(p);
  let todo = want.filter((r) => !led.rows[r.seedId]?.id);
  if (!todo.length) { say(`${p.flow}: ${want.length} row(s) already in the ledger`); return; }
  if (OFFLINE) { rep.wouldCreate = todo.length; rep.batches = Math.ceil(todo.length / BATCH); return; }
  // adopt rows that already exist (a previous run created them but the ledger does not know, or a 5xx batch committed)
  const live = await readAllForm(F);
  rep.liveBefore = live.length;
  for (const r of todo) {
    const hits = live.filter((x) => keyMatches(r.key, r, x));
    if (hits.length >= 1) { led.rows[r.seedId] = { id: hits[0]._id, via: "adopted", at: new Date().toISOString(), ...(hits.length > 1 ? { duplicatesLive: hits.map((h) => h._id) } : {}) }; rep.adopted++; if (hits.length > 1) rep.failed.push({ seedId: r.seedId, error: `business key matches ${hits.length} live rows (${hits.map((h) => h._id)}); adopted the first, nothing deleted` }); }
  }
  saveLedger();
  todo = todo.filter((r) => !led.rows[r.seedId]?.id);
  const ready = [];
  for (const r of todo) {
    try { ready.push({ r, body: resolveFields(r.fields) }); } catch (e) { if (e instanceof Missing) rep.skippedDeps.push({ seedId: r.seedId, missing: e.ref }); else throw e; }
  }
  if (MODE !== "apply") { rep.wouldCreate = ready.length; rep.batches = Math.ceil(ready.length / BATCH); say(`${p.flow}: would create ${ready.length} row(s) in ${rep.batches} batch(es); ${rep.adopted} adopted; ${rep.skippedDeps.length} waiting on dependencies`); return; }
  for (let i = 0; i < ready.length; i += BATCH) {
    const chunk = ready.slice(i, i + BATCH);
    const res = await call("POST", `/form/2/{acc}/${F}/batch${Q}`, chunk.map((x) => ({ ...x.body, _is_created: true })));
    const echo = Array.isArray(res.body) ? res.body : null;
    const at = new Date().toISOString();
    if (res.status < 300 && echo && echo.length === chunk.length && echo.every((e, k) => e?._id && keyMatches(chunk[k].r.key, chunk[k].r, e))) {
      chunk.forEach((x, k) => { led.rows[x.r.seedId] = { id: echo[k]._id, via: "batch", at }; });
      rep.created += chunk.length;
      saveLedger();
      say(`${p.flow}: batch ${i / BATCH + 1}/${Math.ceil(ready.length / BATCH)} → ${chunk.length} created`);
      continue;
    }
    // ambiguous (5xx, or an echo that does not line up): it may have committed — re-read and match by key, never replay
    const again = await readAllForm(F);
    let matched = 0;
    for (const x of chunk) { const hit = again.find((l) => keyMatches(x.r.key, x.r, l)); if (hit) { led.rows[x.r.seedId] = { id: hit._id, via: "batch (matched after re-read)", at }; matched++; } }
    saveLedger();
    rep.created += matched;
    if (res.status < 300 && matched === chunk.length) { (rep.notes ||= []).push(`batch ${i / BATCH + 1}: echo did not line up; all ${matched} rows found by key after a re-read`); continue; }
    // Kissflow's own quota (429 TooManyRequests, not a Cloudflare page) trips after ~18 batch creates per window: when
    // nothing from the chunk landed, wait the window out and send the same chunk again (the ledger is already saved).
    if (res.status === 429 && matched === 0 && quota.waits < QUOTA_MAX_WAITS) {
      quota.waits++;
      say(`${p.flow}: batch ${i / BATCH + 1} hit the Kissflow request quota; waiting ${QUOTA_WAIT_MS / 60_000} min (${quota.waits}/${QUOTA_MAX_WAITS}), then resending it`);
      await sleep(QUOTA_WAIT_MS);
      i -= BATCH;
      continue;
    }
    const e = { batch: i / BATCH + 1, rows: chunk.length, matchedAfterReRead: matched, response: errOf(res) };
    rep.failed.push(e);
    throw new Error(`${p.flow}: batch ${e.batch} answered ${res.status}; ${matched}/${chunk.length} rows found after a re-read — fix the cause, then re-run (the ledger is saved) ${J(e.response)}`);
  }
}

// ── Phase A': fill fields on dataform rows that already exist (--update) ─────────────────────────────────────
// One read of the flow, then per row the payload fields the live row lacks (blank), resolved like a create, sent as
// POST …/batch [{ _id, …fields }] (the app writer's update route), 50 rows a call. A differing non-blank value is only
// changed when --overwrite names it; otherwise it is listed under `left`. Re-runs find nothing left to write.
// blank: nothing, "", [] or an empty reference ({} — how a dataform list returns an unset Reference field)
const isBlank = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !Array.isArray(v) && !v._id && Object.keys(v).length === 0);
async function updateForms(p) {
  const rep = R(p), led = L(p.flow), F = serverFlow(p);
  const have = rowsOf(p).filter((r) => led.rows[r.seedId]?.id);
  const u = (rep.update = { rows: have.length, toUpdate: 0, updated: 0, fields: {}, left: [], skippedDeps: [] });
  if (!have.length || OFFLINE) return;
  const byId = new Map((await readAllForm(F)).map((x) => [x._id, x]));
  const todo = [];
  for (const r of have) {
    const live = byId.get(led.rows[r.seedId].id);
    if (!live) { u.left.push({ seedId: r.seedId, note: `ledger id ${led.rows[r.seedId].id} not found live` }); continue; }
    const write = {};
    for (const [k, v] of Object.entries(r.fields || {})) {
      if (sameValue(v, live[k])) continue;
      if (isBlank(live[k]) || OVERWRITE.has(`${p.flow}.${k}`)) write[k] = v;
      else u.left.push({ seedId: r.seedId, field: k, payload: v?.$ref || v?.$kfId ? `→ ${(v.$ref || v.$kfId).seedId}` : v, live: live[k]?._id ?? live[k] });
    }
    if (!Object.keys(write).length) continue;
    try { todo.push({ r, body: { _id: led.rows[r.seedId].id, ...resolveFields(write) } }); } catch (e) { if (e instanceof Missing) u.skippedDeps.push({ seedId: r.seedId, missing: e.ref }); else throw e; }
    for (const k of Object.keys(write)) u.fields[k] = (u.fields[k] || 0) + 1;
  }
  u.toUpdate = todo.length;
  if (MODE !== "apply") { say(`${p.flow}: would update ${todo.length} existing row(s) (${J(u.fields)}); ${u.left.length} differing value(s) left; ${u.skippedDeps.length} waiting on dependencies`); return; }
  for (let i = 0; i < todo.length; i += BATCH) {
    const chunk = todo.slice(i, i + BATCH);
    const res = await call("POST", `/form/2/{acc}/${F}/batch${Q}`, chunk.map((x) => x.body));
    if (res.status === 429 && quota.waits < QUOTA_MAX_WAITS) { quota.waits++; say(`${p.flow}: update batch hit the Kissflow request quota; waiting ${QUOTA_WAIT_MS / 60_000} min, then resending it`); await sleep(QUOTA_WAIT_MS); i -= BATCH; continue; }
    if (res.status >= 300) { const e = { update: i / BATCH + 1, rows: chunk.length, response: errOf(res) }; rep.failed.push(e); throw new Error(`${p.flow}: update batch ${e.update} answered ${res.status} ${J(e.response)} (an update is safe to re-run)`); }
    u.updated += chunk.length;
    chunk.forEach((x) => { led.rows[x.r.seedId].updatedAt = new Date().toISOString(); });
    saveLedger();
    say(`${p.flow}: update batch ${i / BATCH + 1}/${Math.ceil(todo.length / BATCH)} → ${chunk.length} row(s)`);
  }
}

// ── Phase A: process items (create + StartEvent submit) ──────────────────────────────────────────────────────
const myItemsCache = {};
async function findInMyItems(p, r) {
  const P = serverFlow(p);
  myItemsCache[P] ||= await scanMyItems(P);
  const title = Object.keys(r.create || {})[0]; // the flow's title field is the first create field
  return myItemsCache[P].filter((x) => keyMatches(r.key, r, x) || (title && x[title] !== undefined && x[title] === r.create[title]));
}
async function createProcess(p, r) {
  const rep = R(p), led = L(p.flow), P = serverFlow(p);
  led.flowId = P;
  let e = led.rows[r.seedId];
  if (e?.pending && !e.id && !OFFLINE) { // a create was sent but never confirmed: look for it before anything else
    const hits = await findInMyItems(p, r);
    if (hits.length === 1) { e = led.rows[r.seedId] = { id: hits[0]._id, aiid: hits[0]._activity_instance_id, via: "adopted (myitems)", at: new Date().toISOString() }; rep.adopted++; saveLedger(); }
    else if (!RETRY_PENDING) { rep.failed.push({ seedId: r.seedId, error: `create sent ${e.pendingAt} but never confirmed; ${hits.length} myitems match(es). Check in Kissflow, then re-run with --retry-pending` }); return; }
  }
  if (!e?.id) {
    if (OFFLINE) { rep.wouldCreate = (rep.wouldCreate || 0) + 1; return; } // offline: the ledger cannot resolve references yet
    let body;
    try { body = resolveFields(r.create); } catch (x) { if (x instanceof Missing) { rep.skippedDeps.push({ seedId: r.seedId, missing: x.ref }); return; } throw x; }
    if (MODE !== "apply") { rep.wouldCreate = (rep.wouldCreate || 0) + 1; return; }
    led.rows[r.seedId] = { pending: true, pendingAt: new Date().toISOString() }; saveLedger();
    const res = await call("POST", `/process/2/{acc}/${P}${Q}`, body);
    if (res.status < 300 && res.body?._id) {
      e = led.rows[r.seedId] = { id: res.body._id, aiid: res.body._activity_instance_id, via: "create", at: new Date().toISOString(), done: [] };
      rep.created++; saveLedger();
    } else if (res.status >= 500) {
      delete myItemsCache[P];
      const hits = await findInMyItems(p, r);
      if (hits.length === 1) { e = led.rows[r.seedId] = { id: hits[0]._id, aiid: hits[0]._activity_instance_id, via: "create (matched after 5xx)", at: new Date().toISOString(), done: [] }; rep.created++; saveLedger(); }
      else { rep.failed.push({ seedId: r.seedId, error: `create answered ${res.status}; ${hits.length} myitems match(es); left pending`, response: errOf(res) }); return; }
    } else {
      delete led.rows[r.seedId]; saveLedger(); // a 4xx did not commit
      throw new Error(`${p.flow} ${r.seedId}: create ${J(errOf(res))}`);
    }
  }
  if (r.start?.action === "submit" && !e.startSubmitted && MODE === "apply") { // the StartEvent fields were the create body
    const s = await call("POST", `/process/2/{acc}/${P}/${e.id}/${e.aiid}/submit${Q}`, {});
    if (s.status < 300) { e.startSubmitted = true; e.done = [...new Set([...(e.done || []), r.start.step])]; e.reached = r.start.step; saveLedger(); }
    else { e.walk = "blocked"; e.error = `StartEvent submit: ${J(errOf(s))}`; saveLedger(); rep.failed.push({ seedId: r.seedId, error: e.error }); }
  }
}

// ── Phase A: board cards ─────────────────────────────────────────────────────────────────────────────────────
const caseListCache = {};
async function createCard(p, r) {
  const rep = R(p), led = L(p.flow), C = serverFlow(p);
  led.flowId = C;
  let e = led.rows[r.seedId];
  if (e?.id) return;
  if (!OFFLINE) {
    caseListCache[C] ||= await readAllCases(C);
    const hits = caseListCache[C].filter((x) => keyMatches(r.key, r, x));
    if (hits.length) { led.rows[r.seedId] = { id: hits[0]._id, via: "adopted", at: new Date().toISOString(), moves: [] }; rep.adopted++; saveLedger(); return; }
    if (e?.pending && !RETRY_PENDING) { rep.failed.push({ seedId: r.seedId, error: `card create sent ${e.pendingAt} but not on the board list; re-run with --retry-pending` }); return; }
  }
  if (OFFLINE) { rep.wouldCreate = (rep.wouldCreate || 0) + 1; return; }
  let body;
  try { body = resolveFields(r.create); } catch (x) { if (x instanceof Missing) { rep.skippedDeps.push({ seedId: r.seedId, missing: x.ref }); return; } throw x; }
  if (MODE !== "apply") { rep.wouldCreate = (rep.wouldCreate || 0) + 1; return; }
  led.rows[r.seedId] = { pending: true, pendingAt: new Date().toISOString() }; saveLedger();
  let res = await call("POST", `/case/2/{acc}/${C}${Q}`, body);
  if (res.status >= 400 && res.status < 500 && /summary/i.test(J(res.body))) { // a 4xx did not commit: the board wants the starter Summary too (master §3.7)
    const title = Object.keys(r.create)[0];
    res = await call("POST", `/case/2/{acc}/${C}${Q}`, { Summary: body[title], ...body });
  }
  if (res.status < 300 && res.body?._id) { led.rows[r.seedId] = { id: res.body._id, via: "create", at: new Date().toISOString(), moves: [] }; rep.created++; saveLedger(); return; }
  if (res.status < 500) { delete led.rows[r.seedId]; saveLedger(); throw new Error(`${p.flow} ${r.seedId}: card create ${J(errOf(res))}`); }
  delete caseListCache[C];
  const hits = (caseListCache[C] = await readAllCases(C)).filter((x) => keyMatches(r.key, r, x));
  if (hits.length) { led.rows[r.seedId] = { id: hits[0]._id, via: "create (matched after 5xx)", at: new Date().toISOString(), moves: [] }; rep.created++; saveLedger(); }
  else rep.failed.push({ seedId: r.seedId, error: `card create answered ${res.status}; not on the board list; left pending`, response: errOf(res) });
}

// ── Phase B: walk process items ──────────────────────────────────────────────────────────────────────────────
async function walkProcess(p, r) {
  const P = serverFlow(p), e = L(p.flow).rows[r.seedId];
  const out = { flow: p.flow, seedId: r.seedId, target: r.target, id: e?.id };
  report.processes.push(out);
  if (!e?.id) { out.walk = "not created"; return; }
  if (e.walk === "at target" || e.walk === "complete" || e.walk === "rejected") { out.walk = e.walk; out.reached = e.reached; return; }
  if (r.start?.action === "stop") { e.walk = "at target"; e.reached = r.start.step; out.walk = e.walk; out.reached = e.reached; saveLedger(); return; } // the target is the StartEvent itself
  if (r.start?.action === "reject" && MODE === "apply") { // reject a draft at its StartEvent (none in the seed; the same route)
    const rj = await call("POST", `/process/2/{acc}/${P}/${e.id}/${e.aiid}/reject${Q}`, { Comment: r.target.why || "Rejected (seed)" });
    if (rj.status < 300) { e.walk = "rejected"; e.reached = r.start.step; } else { e.walk = "blocked"; e.error = `reject at ${r.start.step}: ${J(errOf(rj))}`; }
    saveLedger(); Object.assign(out, { walk: e.walk, reached: e.reached, ...(e.error ? { error: e.error } : {}) }); return;
  }
  if (!e.startSubmitted) { out.walk = e.walk || "start not submitted"; out.error = e.error; return; }
  if (MODE !== "apply") { out.walk = `would walk ${r.steps.filter((s) => s.action && !(e.done || []).includes(s.step)).length} step(s)`; return; }
  const done = new Set(e.done || []);
  const order = r.steps.filter((s) => s.action).map((s) => s.step);
  delete e.walk; delete e.error; // a re-run retries a blocked walk from where the item is
  for (const s of r.steps) {
    if (s.skipped || s.terminal || !s.action || done.has(s.step)) continue;
    const st = await itemState(P, e.id, e.aiid);
    if (!st.ok) { e.walk = "blocked"; e.error = `read at ${s.step}: ${J(st.err)}`; break; }
    if (st.status === "Rejected") { if (s.action === "reject") { e.walk = "rejected"; e.reached = s.step; } else { e.walk = "blocked"; e.error = `the item is Rejected before step "${s.step}"`; } break; }
    let ctx = st.contexts.find((c) => c.step === s.step);
    if (!ctx && st.contexts.length === 1 && st.step === s.step) ctx = st.contexts[0];
    if (!ctx) {
      // resumed after a submit whose ledger save was lost: the item already sits at a later step of the path
      const later = st.contexts.map((c) => order.indexOf(c.step)).filter((i) => i > order.indexOf(s.step));
      if ((later.length && later.length === st.contexts.length) || (st.status === "Completed" && r.target.step === "Closed")) { done.add(s.step); e.done = [...done]; continue; }
      e.walk = "blocked"; e.error = `expected step "${s.step}", the item is at ${J(st.contexts.map((c) => c.step))} (status ${st.status})`; break;
    }
    e.aiid = ctx.aiid;
    if (Object.keys(s.write || {}).length) {
      let body;
      try { body = resolveFields(s.write); } catch (x) { if (x instanceof Missing) { e.walk = "blocked"; e.error = `at ${s.step}: ${x.message}`; break; } throw x; }
      const u = await call("POST", `/process/2/{acc}/${P}/${e.id}/${ctx.aiid}${Q}`, body);
      if (u.status >= 300) { e.walk = "blocked"; e.error = `update at ${s.step}: ${J(errOf(u))}`; break; }
    }
    if (s.action === "stop") { e.walk = "at target"; e.reached = s.step; break; }
    if (s.action === "reject") { // the step's decision note is the reject comment
      const note = Object.entries(s.write || {}).find(([k, v]) => /Note$/.test(k) && typeof v === "string")?.[1] || r.target.why || "Rejected (seed)";
      const rj = await call("POST", `/process/2/{acc}/${P}/${e.id}/${ctx.aiid}/reject${Q}`, { Comment: note });
      if (rj.status >= 300) { e.walk = "blocked"; e.error = `reject at ${s.step}: ${J(errOf(rj))}`; break; }
      e.walk = "rejected"; e.reached = s.step; break;
    }
    const sub = await call("POST", `/process/2/{acc}/${P}/${e.id}/${ctx.aiid}/submit${Q}`, {});
    if (sub.status >= 300) { e.walk = "blocked"; e.error = `submit at ${s.step}: ${J(errOf(sub))}`; break; }
    done.add(s.step); e.done = [...done]; e.reached = s.step; saveLedger();
  }
  if (!e.walk) {
    if (r.target.step === "Closed") { const st = await itemState(P, e.id, e.aiid); e.walk = st.ok && st.status === "Completed" ? "complete" : "blocked"; if (e.walk === "blocked") e.error = `expected Completed, got ${st.status} at ${J(st.contexts?.map((c) => c.step))}`; e.reached = "Closed"; }
  }
  if (e.walk === "blocked") { const st = await itemState(P, e.id, e.aiid); e.at = st.ok ? (st.status === "Completed" ? "Closed" : st.contexts.map((c) => c.step).join(" + ")) : "unreadable"; }
  else delete e.at;
  saveLedger();
  Object.assign(out, { walk: e.walk, reached: e.reached, ...(e.at ? { at: e.at } : {}), done: e.done, ...(e.error ? { error: e.error } : {}) });
  say(`${p.flow} ${r.seedId}: ${e.walk}${e.walk === "blocked" ? ` at ${e.at} (last submitted: ${e.reached})` : e.reached ? ` at ${e.reached}` : ""}${e.error ? ` — ${e.error}` : ""}`);
}

// ── Phase B: board moves ─────────────────────────────────────────────────────────────────────────────────────
const statusCache = {};
async function boardStatuses(C) {
  if (statusCache[C]) return statusCache[C];
  const meta = (await call("GET", `/flow/2/{acc}/case/${C}${Q}`)).body;
  const cfd = (await call("GET", `/metadata/2/{acc}/case/${C}/caseflow/${meta?._default_workflow_id}/draft`)).body;
  return (statusCache[C] = Object.fromEntries((cfd?.[cfd?.Root]?.["CaseFlow::Status"] || []).map((id) => [cfd[id]?.Name, id])));
}
async function moveCard(p, r) {
  const C = serverFlow(p), e = L(p.flow).rows[r.seedId];
  const out = { flow: p.flow, seedId: r.seedId, target: r.targetStatus, id: e?.id };
  report.boards.push(out);
  if (!e?.id) { out.status = "not created"; return; }
  if (MODE !== "apply") { out.status = `would move ${r.moves.filter((m) => !(e.moves || []).includes(m)).length} time(s)`; return; }
  const ids = await boardStatuses(C);
  for (const to of r.moves) {
    if ((e.moves || []).includes(to)) continue;
    const cur = (await call("GET", `/case/2/{acc}/${C}/${e.id}${Q}`)).body;
    if (cur?._status_name === to) { e.moves = [...(e.moves || []), to]; continue; }
    if (!ids[to]) { e.error = `no status "${to}" on the board`; break; }
    const mv = await call("POST", `/case/2/{acc}/${C}/${e.id}/${cur?._status_id}/move${Q}`, { _status_id: ids[to] });
    if (mv.status >= 300) { e.error = `move → ${to}: ${J(errOf(mv))}`; break; }
    e.moves = [...(e.moves || []), to]; saveLedger();
  }
  saveLedger();
  Object.assign(out, { moves: e.moves, ...(e.error ? { error: e.error } : {}) });
}

// ── Phase C: read back ───────────────────────────────────────────────────────────────────────────────────────
// A process item read through a step's activity instance omits the sections Hidden at that step, so those fields are
// not compared there (counted as hiddenAtStep). The IR says which section each field sits in and what each step hides.
const IR = JSON.parse(readFileSync(join(ROOT, "runs/current/app-spec.json"), "utf8"));
function hiddenAt(flow, stepNames) {
  const f = IR.forms.find((x) => x.name === flow);
  const steps = (f?.workflow?.steps || []).flatMap((s) => (s.branches ? s.branches.flatMap((b) => b.steps || [b]) : [s])).filter((s) => stepNames.includes(s.name));
  if (!steps.length) return new Set();
  return new Set(f.fields.filter((x) => steps.every((s) => s.field_permissions?.[x.section] === "Hidden")).map((x) => x.id));
}
function sameValue(exp, act) {
  if (exp && typeof exp === "object" && (exp.$ref || exp.$kfId)) { const id = idOf((exp.$ref || exp.$kfId).flow, (exp.$ref || exp.$kfId).seedId); return id !== undefined && (act?._id ?? act) === id; }
  if (act === undefined || act === null || act === "") return false;
  if (Array.isArray(exp)) { const a = (Array.isArray(act) ? act : [act]).map((x) => (x && typeof x === "object" ? x.Name ?? x.name ?? x._id : x)).map(String); return a.length === exp.length && exp.every((x) => a.includes(String(x))); }
  if (typeof exp === "number") return Math.abs(Number(act) - exp) < 0.01;
  if (typeof exp === "boolean") return act === exp || String(act) === String(exp);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(exp)) return Date.parse(act) === Date.parse(exp);
  if (/^\d{4}-\d{2}-\d{2}$/.test(exp)) return String(act).slice(0, 10) === exp;
  return String(act) === exp || String(act).replace(/\s+/g, " ").trim() === exp.replace(/\s+/g, " ").trim();
}
function compare(expected, actual) {
  const mism = [];
  for (const [k, v] of Object.entries(expected)) if (!sameValue(v, actual?.[k])) mism.push({ field: k, expected: v?.$ref || v?.$kfId ? `→ ${idOf((v.$ref || v.$kfId).flow, (v.$ref || v.$kfId).seedId)}` : v, actual: actual?.[k]?._id ?? actual?.[k] });
  return mism;
}
function pickSample(list, n) { if (list.length <= n) return list; const out = [list[0], list[list.length - 1]]; for (let i = 1; out.length < n; i++) out.push(list[Math.floor((i * list.length) / n)]); return [...new Set(out)]; }
async function verifyFlow(p) {
  const rep = R(p), led = L(p.flow), want = rowsOf(p), mine = want.filter((r) => led.rows[r.seedId]?.id);
  const v = (rep.verify = { expected: want.length, inLedger: mine.length });
  if (p.family === "form") {
    const live = await readAllForm(serverFlow(p));
    const liveIds = new Set(live.map((x) => x._id));
    v.liveCount = live.length;
    v.ledgerIdsFoundLive = mine.filter((r) => liveIds.has(led.rows[r.seedId].id)).length;
    const sample = pickSample(mine, SAMPLE);
    v.sample = sample.map((r) => ({ seedId: r.seedId, mismatches: compare(r.fields, live.find((x) => x._id === led.rows[r.seedId].id)) }));
  } else if (p.family === "process") {
    v.items = [];
    for (const r of mine) {
      const e = led.rows[r.seedId];
      const st = await itemState(serverFlow(p), e.id, e.aiid);
      const expected = { ...r.create };
      for (const s of r.steps || []) { if (!s.action || !(e.done || []).includes(s.step) && !(s.action === "stop" && e.walk === "at target" && e.reached === s.step)) continue; Object.assign(expected, s.write || {}); }
      const where = st.ok ? (st.status === "Completed" ? "Closed" : st.contexts.map((c) => c.step).join(" + ") || st.step) : `unreadable ${J(st.err)}`;
      const hidden = st.ok ? hiddenAt(p.flow, st.contexts.filter((c) => c.aiid === e.aiid).map((c) => c.step)) : new Set();
      const visible = Object.fromEntries(Object.entries(expected).filter(([k]) => !hidden.has(k)));
      v.items.push({ seedId: r.seedId, target: r.target.step, at: where, status: st.status, atTarget: st.ok && (r.target.action === "reject" ? st.status === "Rejected" : r.target.step === "Closed" ? st.status === "Completed" : st.contexts.some((c) => c.step === r.target.step) || st.step === r.target.step), checked: Object.keys(visible).length, hiddenAtStep: Object.keys(expected).length - Object.keys(visible).length, mismatches: st.ok ? compare(visible, st.item) : [] });
    }
    v.liveCount = v.items.filter((x) => x.status).length;
  } else {
    v.items = [];
    for (const r of mine) {
      const g = await call("GET", `/case/2/{acc}/${serverFlow(p)}/${led.rows[r.seedId].id}${Q}`);
      v.items.push({ seedId: r.seedId, target: r.targetStatus, status: g.body?._status_name, atTarget: g.body?._status_name === r.targetStatus, mismatches: g.status === 200 ? compare(r.create, g.body) : [{ error: errOf(g) }] });
    }
    v.liveCount = v.items.filter((x) => x.status).length;
  }
  const mm = (v.sample || v.items).reduce((a, x) => a + x.mismatches.length, 0);
  v.fieldMismatches = mm;
  v.ok = v.inLedger === v.expected && (p.family !== "form" || v.ledgerIdsFoundLive === v.inLedger) && mm === 0 && (v.items || []).every((x) => x.atTarget !== false);
  say(`verify ${p.flow}: ${v.inLedger}/${v.expected} in ledger, live ${v.liveCount}${p.family === "form" ? `, ledger ids live ${v.ledgerIdsFoundLive}` : ""}, ${mm} field mismatch(es)${v.items ? `, at target ${v.items.filter((x) => x.atTarget).length}/${v.items.length}` : ""} → ${v.ok ? "OK" : "CHECK"}`);
}

// ── preconditions ────────────────────────────────────────────────────────────────────────────────────────────
async function preconditions() {
  const pre = { validation: validation.result, payloadRows: payloads.reduce((a, p) => a + p.rows.length, 0) };
  const unmapped = payloads.filter((p) => !idMap.genToServer[p.flowId]).map((p) => p.flowId);
  pre.flowIdsUnmapped = unmapped;
  if (validation.result !== "PASS") throw new Error(`seed/validation.json is ${validation.result}: rebuild the payloads first (build-payloads.mjs --strict)`);
  if (unmapped.length) throw new Error(`payload flows with no server id in ${ID_MAP}: ${unmapped.join(", ")}`);
  if (OFFLINE) return pre;
  const v = await call("GET", `/user/2/{acc}/api/verify`);
  const user = v.body?.User;
  pre.apiUser = user ? { _id: user._id, Name: user.Name } : errOf(v);
  const roles = rows((await call("GET", `/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`)).body);
  const needed = new Set(payloads.filter((p) => p.family === "process" && selected.includes(p)).flatMap((p) => p.rows.flatMap((r) => [r.start, ...(r.steps || [])].filter((s) => s?.actor).map((s) => s.actor))));
  pre.roles = [];
  for (const name of needed) {
    const role = roles.find((r) => String(r.Name).trim().toLowerCase() === name.toLowerCase());
    const g = role ? (await call("GET", `/app_role/2/{acc}/${role._id}${Q}`)).body : null;
    pre.roles.push({ role: name, member: Boolean(g && (g.Members ?? g.Users ?? []).some((m) => m._id === user?._id)) });
  }
  if (pre.roles.some((r) => !r.member)) throw new Error(`the API user is not a member of ${pre.roles.filter((r) => !r.member).map((r) => r.role).join(", ")} — process steps cannot be submitted`);
  return pre;
}

// ── main ─────────────────────────────────────────────────────────────────────────────────────────────────────
async function main() {
  let code = 0;
  try {
    report.preconditions = await preconditions();
    say(`${MODE}${OFFLINE ? " (offline)" : ""}: ${selected.length} flow(s), ${selected.reduce((a, p) => a + rowsOf(p).length, 0)} row(s) selected; phase ${PHASE}; gap ${GAP_MS} ms`);
    if (PHASE === "create" || PHASE === "all") {
      for (const p of selected) {
        if (p.family === "form") { await createForms(p); if (UPDATE) await updateForms(p); }
        else if (p.family === "process") { for (const r of rowsOf(p)) await createProcess(p, r); const rep = R(p); say(`${p.flow}: created ${rep.created}, adopted ${rep.adopted}${rep.wouldCreate ? `, would create ${rep.wouldCreate}` : ""}, waiting ${rep.skippedDeps.length}, failed ${rep.failed.length}`); }
        else { for (const r of rowsOf(p)) await createCard(p, r); const rep = R(p); say(`${p.flow}: created ${rep.created}, adopted ${rep.adopted}${rep.wouldCreate ? `, would create ${rep.wouldCreate}` : ""}, waiting ${rep.skippedDeps.length}`); }
      }
    }
    if (!OFFLINE && (PHASE === "walk" || PHASE === "all")) {
      for (const p of selected.filter((x) => x.family === "process")) for (const r of rowsOf(p)) await walkProcess(p, r);
      for (const p of selected.filter((x) => x.family === "case")) for (const r of rowsOf(p)) await moveCard(p, r);
    }
    if (!OFFLINE && (PHASE === "verify" || PHASE === "all") && MODE === "apply") for (const p of selected) await verifyFlow(p);
    if (OFFLINE || MODE !== "apply") {
      const est = estimate();
      report.estimate = est;
      say(`estimate: ~${est.requests} request(s) (${est.writes} writes) ≈ ${Math.ceil((est.requests * GAP_MS) / 60000)} min at --gap ${GAP_MS}, before retries and Cloudflare pauses`);
    }
    const blocked = report.processes.filter((x) => x.walk === "blocked" || x.error);
    const verifyBad = Object.values(report.flows).filter((f) => f.verify && !f.verify.ok);
    report.ok = !Object.values(report.flows).some((f) => f.failed.length) && !blocked.length && !verifyBad.length;
    report.summary = { flows: Object.keys(report.flows).length, created: sum(Object.values(report.flows).map((f) => f.created)), adopted: sum(Object.values(report.flows).map((f) => f.adopted)), waitingOnDependencies: sum(Object.values(report.flows).map((f) => f.skippedDeps.length)), updated: sum(Object.values(report.flows).map((f) => f.update?.updated)), updateLeft: sum(Object.values(report.flows).map((f) => f.update?.left.length)), failed: sum(Object.values(report.flows).map((f) => f.failed.length)), processesAtTarget: report.processes.filter((x) => x.walk === "at target" || x.walk === "complete" || x.walk === "rejected").length, processesBlocked: blocked.length, verifyNotOk: verifyBad.map((f) => f.flowId) };
    say(`summary ${J(report.summary)}`);
    code = report.ok ? 0 : 1;
  } catch (e) {
    report.errors.push(String(e.message || e));
    console.error(`${e instanceof RateLimited ? "RATE LIMITED" : "FAILED"}: ${e.message || e}`);
    code = e instanceof RateLimited ? 3 : 1;
  } finally { saveLedger(); saveReport(); }
  return code;
}
const sum = (xs) => xs.reduce((a, b) => a + (Number(b) || 0), 0);
function estimate() { // requests still to make for the selection (dry run)
  let requests = 0, writes = 0;
  for (const p of selected) {
    const want = rowsOf(p), led = L(p.flow), todo = want.filter((r) => !led.rows[r.seedId]?.id);
    if (p.family === "form") { const pages = Math.ceil(Math.max(want.length, 1) / PAGE); const b = Math.ceil(todo.length / BATCH); requests += (todo.length ? pages : 0) + b + pages; writes += b; }
    else if (p.family === "process") {
      requests += todo.length ? 1 : 0; // myitems scan only when a create is ambiguous (not counted), one per item otherwise
      for (const r of want) {
        const e = led.rows[r.seedId] || {}, done = new Set(e.done || []);
        const steps = (r.steps || []).filter((s) => s.action && !done.has(s.step));
        const w = (e.id ? 0 : 1) + (r.start?.action === "submit" && !e.startSubmitted ? 1 : 0) + steps.reduce((a, s) => a + (Object.keys(s.write || {}).length ? 1 : 0) + (s.action === "submit" ? 1 : 0), 0);
        requests += w + steps.length + 1; writes += w; // + one GET per step entered + one verify GET
      }
    } else { requests += 1 + 2 + todo.length + want.reduce((a, r) => a + r.moves.length * 2, 0) + want.length; writes += todo.length + want.reduce((a, r) => a + r.moves.length, 0); }
  }
  return { requests, writes };
}
process.exit(await main());
