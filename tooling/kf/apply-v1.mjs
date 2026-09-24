#!/usr/bin/env node
// Phase 5 apply runner: Promotion Governance blueprint (runs/current/app-spec.json) -> Kissflow app
// Promotion_Management_POC_A00. Built on apply-ir.mjs (reuse app, page/nav/app-publish guard, page_size fix,
// comparison fix) and closes the verifier's runner items: C2 (automations stripped), C3 (step-permission
// back-refs always, read back, fail loudly), I2 (sequential grants + read-back audit), I6 (exact-id pre-flight),
// M3 (board-page error expected under the guard), M4 (one automatic re-run on publish-order failures).
//
// usage
//   node tooling/kf/apply-v1.mjs                      plan only (= --dry-run, the DEFAULT). Makes read-only GETs
//                                                     to classify each flow/list/role as create / update / conflict
//   node tooling/kf/apply-v1.mjs --dry-run --offline  plan from the IR alone, no network at all
//   node tooling/kf/apply-v1.mjs --apply              perform the apply (WRITES to Kissflow), then write the report
//   node tooling/kf/apply-v1.mjs --audit              read-only: roles, API-user membership, step permissions and
//                                                     a grant read-back (run it again after building integrations
//                                                     by hand: CAFM saw member roles flip to DataAdmin afterwards)
//   options  --ir <spec>      default runs/current/app-spec.json
//            --state <dir>    default runs/current/apply-state   (apply-state.json, id-map.json, backups/)
//            --report <file>  default runs/current/apply-report.json (written by --apply; --audit only if given)
//            --json           dry-run: print the full plan as JSON instead of the summary
//            --gap <ms>       minimum spacing between request starts, all clients (default 250)
//
// --apply, in order (stops at the first failed gate, still writing the report):
//   1. pre-flight (I6)  every flow/list by EXACT id: GET …/{id}/draft (lists: GET /flow/…/list/{id}); 404 = free,
//                       an id owned by THIS app = update in place, an id or a name owned by another app = ABORT.
//                       Names are also diffed against the whole account (explore).
//   2. roles            list with page_size=200, reuse by normalised name, create the missing ones, re-list.
//   3. lists + items    create free list shells, POST the full item set (REPLACE semantics), read items back.
//   4. flows            applyInto (applyIR, reuse app) with automations [] (C2), pages [], permissions []
//                       (grants run in step 7), list items skipped (step 3 wrote them), creator role PUT blocked.
//                       Every flow is then read back: it must exist, belong to this app and carry the IR name.
//   5. step perms (C3)  per process: fixStepPerms ALWAYS (back-refs + comparison re-home in one draft PUT), read
//                       back Permission entities vs Column::Permission back-refs; fail loudly if back-refs are 0
//                       or fewer than the Permission entities, or a Boolean-category > < >= <= != node remains.
//   6. publish          each process is published after its draft passes step 5, then read back again.
//   7. grants (I2)      sequential member/batch (+ report View, + formview Viewer for dataforms), 423/429 retried
//                       by tooling/kf/client.mjs, never a blind 5xx write retry.
//   8. audit            read every flow's members (and report members) back against permissions[]; one sequential
//                       regrant pass for mismatched pairs, then re-audit; mismatches are reported, exit 1.
//   9. API user         add the key's user (GET /user/2/{acc}/api/verify) to all IR roles via Users[] PUT,
//                       verify each with the per-role GET (UserCount + Members), research/13 Q8.
//  10. report           runs/current/apply-report.json (ids, statuses, counts; never secrets).
// Leaves every non-IR artifact alone (ZZ Probe flows/role, Admin/User roles, app nav, pages, integrations).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { APP, applyInto, fixStepPerms, stepPermsStatus } from "./apply-ir.mjs";
import { client } from "./client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENGINE = join(ROOT, "engine");
const { normalizeIR, buildApp } = await import(join(ENGINE, "builders.mjs"));
const { flowGrant } = await import(join(ENGINE, "client.mjs"));
const { slug } = await import(join(ENGINE, "util.mjs"));

const EXPECTED_APP = "Promotion_Management_POC_A00";
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const MODE = args.includes("--apply") ? "apply" : args.includes("--audit") ? "audit" : "dry-run";
const OFFLINE = args.includes("--offline");
const IR_PATH = resolve(flag("--ir") || join(ROOT, "runs/current/app-spec.json"));
const STATE = resolve(flag("--state") || join(ROOT, "runs/current/apply-state"));
const REPORT = resolve(flag("--report") || join(ROOT, "runs/current/apply-report.json"));
if (args.includes("--apply") && args.includes("--audit")) { console.error("choose one of --apply / --audit"); process.exit(2); }
if (OFFLINE && MODE !== "dry-run") { console.error("--offline is for --dry-run only"); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// PACING for EVERY request this process makes (the engine's client inside applyIR and tooling/kf/client.mjs
// both use global fetch): request starts are spaced >= GAP_MS apart, and a Cloudflare challenge page
// (429 "Just a moment…", seen on this tenant after a 4-wide GET burst, 2026-09-25) pauses ALL traffic for a
// growing cool-down; after MAX_CHALLENGES in a row the run aborts (every step is re-runnable: wait ~15 min).
const GAP_MS = Number(flag("--gap") || 250), COOL_MS = 20000, MAX_CHALLENGES = 4;
const pacing = { requests: 0, challenges: 0, consecutive: 0 };
if (!OFFLINE) {
  const realFetch = globalThis.fetch;
  let nextStart = 0, chain = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    const slot = chain.then(async () => {
      if (pacing.consecutive > MAX_CHALLENGES) throw new Error(`Cloudflare rate-limit challenge ${pacing.consecutive}x in a row — aborting; wait ~15 min and re-run (idempotent)`);
      const w = nextStart - Date.now(); if (w > 0) await sleep(w);
      nextStart = Date.now() + GAP_MS;
    });
    chain = slot.catch(() => {});
    await slot;
    pacing.requests++;
    const res = await realFetch(url, init);
    if (res.status === 429 && /just a moment|cloudflare/i.test(await res.clone().text().catch(() => ""))) {
      pacing.challenges++; pacing.consecutive++;
      nextStart = Math.max(nextStart, Date.now() + COOL_MS * pacing.consecutive);
      console.error(`   ! Cloudflare challenge (${pacing.consecutive}) — pausing all requests ${(COOL_MS * pacing.consecutive) / 1000}s`);
    } else pacing.consecutive = 0;
    return res;
  };
}
const base = OFFLINE ? null : client();
const kf = base && { ...base, call: (method, path, body, opts = {}) => base.call(method, path, body, { retries: String(method).toUpperCase() === "GET" ? 6 : 4, ...opts }) };
const Q = `?_application_id=${APP}`;
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
const errOf = (r) => ({ status: r?.status, type: r?.body?.type, message: String(r?.body?.en_message || r?.body?.message || (typeof r?.body === "string" ? r.body : "")).slice(0, 200) });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function pMap(items, limit, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
const normRole = (n) => String(n || "").trim().toLowerCase();
const sameSet = (a = [], b = []) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

// ─────────────────────────────────────────────────────────────────────────────────────── plan (pure, offline)
function buildPlan(ir) {
  if (APP !== EXPECTED_APP) throw new Error(`.env KF_APP_ID is ${APP}, this runner only targets ${EXPECTED_APP}`);
  if (ir.app?.id && ir.app.id !== EXPECTED_APP) throw new Error(`IR app.id ${ir.app.id} is not ${EXPECTED_APP}`);
  const applyIr = structuredClone(ir);
  const stripped = { automations: (applyIr.automations || []).length, integration_notes: (applyIr.integration_notes || []).length, pages: (applyIr.pages || []).length };
  applyIr.automations = []; // C2: showcases are built by hand in the builder (integration_notes), never by the engine
  applyIr.pages = []; // ARCH-21: Custom UI, no native pages
  delete applyIr.integration_notes;
  const flowIr = { ...structuredClone(applyIr), permissions: [] }; // grants run sequentially in step 7 (I2)

  const bad = [...(ir.forms || []).map((f) => f.name), ...(ir.lists || []).map((l) => l.name)].filter((n) => !/^PG /.test(n));
  if (bad.length) throw new Error(`ARCH-01: every flow and list must carry the "PG " prefix; offending: ${bad.join(", ")}`);

  const famOf = (ft) => (ft === "Process" ? "process" : ft === "Case" || ft === "Board" ? "case" : "form");
  const flows = (ir.forms || []).map((f) => ({ gen: f.id || `${slug(f.name)}_A00`, name: f.name, flowType: f.flowType || "Form", family: famOf(f.flowType) }));
  const lists = (ir.lists || []).map((l) => ({ gen: l.id || `${slug(l.name)}_A00`, name: l.name, items: l.items || [], family: "list" }));
  const roles = (ir.roles || []).map((r) => (typeof r === "string" ? r : r.name));

  // compiled expectations per process (C3 read-back targets), from the same builder applyIR uses
  const { artifacts } = buildApp(normalizeIR(structuredClone(flowIr), { pageMode: "none" }), { pageMode: "none" });
  const processes = artifacts.filter((a) => a.type === "process").map((a) => {
    const b = a.blob;
    const perms = Object.values(b).filter((e) => e?.Kind === "Permission" && e.Activity && e.Column);
    const conditions = Object.values(b).filter((e) => e?.Kind === "Activity" && e["Activity::Expression"]?.length).map((e) => `${e.Name}: ${b[e["Activity::Expression"][0]]?.ExpressionStr}`);
    return { gen: a.id, name: b[a.id]?.Name, permissions: perms.length, mandatory: perms.filter((p) => p.Permission === "Mandatory").length, conditions };
  });
  const integrationArtifacts = artifacts.filter((a) => a.type === "integration").length;
  if (integrationArtifacts) throw new Error(`C2: ${integrationArtifacts} integration artifact(s) would be built; automations must be []`);

  const formByName = new Map((ir.forms || []).map((f) => [f.name, f]));
  const seen = new Set();
  const grants = (applyIr.permissions || []).map((p) => {
    const f = formByName.get(p.model);
    if (!f) throw new Error(`permission ${p.role} -> ${p.model}: unknown flow`);
    if (!roles.includes(p.role)) throw new Error(`permission ${p.role} -> ${p.model}: unknown role`);
    const key = `${p.role}::${p.model}`;
    if (seen.has(key)) throw new Error(`duplicate permission ${key}`);
    seen.add(key);
    const editable = (p.level || "Editable") !== "ReadOnly";
    const admin = /admin|owner|sole mover|coordinat/i.test(p.intent || ""); // same rule as engine applyIR
    const g = flowGrant(f.flowType || "Form", { editable, admin });
    return { role: p.role, model: p.model, gen: f.id || `${slug(f.name)}_A00`, level: p.level, family: g.family, Role: g.role, Permission: g.permission };
  });
  return { applyIr, flowIr, stripped, flows, lists, roles, processes, grants, irHash: createHash("sha256").update(JSON.stringify(ir)).digest("hex").slice(0, 16) };
}

// ─────────────────────────────────────────────────────────────────────────── state (id-map shared with applyIR)
const idMapFile = join(STATE, "id-map.json");
function readIdMap() {
  if (!existsSync(idMapFile)) return { app: APP, genToServer: {} };
  const m = JSON.parse(readFileSync(idMapFile, "utf8"));
  if (m.app && m.app !== APP) throw new Error(`${idMapFile} points at ${m.app}, expected ${APP}`);
  return { app: APP, genToServer: m.genToServer || {} };
}
function writeIdMap(m) { mkdirSync(STATE, { recursive: true }); writeFileSync(idMapFile, JSON.stringify(m, null, 1) + "\n"); }

// ───────────────────────────────────────────────────────────────────────────────────── 1. pre-flight (I6)
const FLOW_TYPES = new Set(["Form", "Process", "Case", "Board", "List", "Dataset"]); // flow names are account-global
async function preflight(plan, idMap) {
  const ex = await kf.call("GET", `/flow/2/{acc}/explore?page_size=200&page_number=1`);
  if (ex.status !== 200 || !Array.isArray(ex.body)) throw new Error(`explore failed: ${JSON.stringify(errOf(ex))}`);
  const account = new Map(); // explore answers the whole account in one page (1750 rows on 2026-09-25; page_size ignored)
  for (const f of ex.body) account.set(f._id, f);
  const byName = new Map();
  for (const f of account.values()) { if (!byName.has(f.Name)) byName.set(f.Name, []); byName.get(f.Name).push(f); }
  const items = [...plan.flows, ...plan.lists];
  const results = await pMap(items, 2, async (x) => {
    const id = idMap.genToServer[x.gen] || x.gen;
    const probe = x.family === "list" ? await kf.call("GET", `/flow/2/{acc}/list/${id}${Q}`) : await kf.call("GET", `/metadata/2/{acc}/${x.family}/${id}/draft`);
    const out = { kind: x.family, name: x.name, id, action: null, reason: null };
    if (probe.status === 404) out.action = "create";
    else if (probe.status === 200) {
      const meta = x.family === "list" ? probe : await kf.call("GET", `/flow/2/{acc}/${x.family}/${id}${Q}`);
      const owner = meta.body?._application_id ?? account.get(id)?._application_id;
      out.owner = owner;
      if (owner === APP && (meta.body?.Name ?? x.name) === x.name) out.action = "update";
      else { out.action = "conflict"; out.reason = owner === APP ? `id ${id} exists in this app but is named "${meta.body?.Name}"` : `id ${id} is owned by app ${owner ?? "(unknown)"}`; }
    } else { out.action = "conflict"; out.reason = `cannot classify id ${id}: ${JSON.stringify(errOf(probe))}`; }
    const clashes = (byName.get(x.name) || []).filter((f) => FLOW_TYPES.has(f.Type) && (f._id !== id || f._application_id !== APP));
    if (clashes.length && out.action !== "conflict") { out.action = "conflict"; out.reason = `name "${x.name}" is already used account-wide by ${clashes.map((f) => `${f._id}@${f._application_id} (${f.Type})`).join(", ")} — applyIR would adopt or rename it`; }
    return out;
  });
  return { accountFlows: account.size, results, conflicts: results.filter((r) => r.action === "conflict") };
}

// ─────────────────────────────────────────────────────────────────────────────────────────── 2. roles
async function listRoles() {
  const r = await kf.call("GET", `/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`);
  if (r.status !== 200) throw new Error(`role list failed: ${JSON.stringify(errOf(r))}`);
  return rows(r.body);
}
async function planRoles(plan) {
  const live = await listRoles();
  return plan.roles.map((name) => { const hits = live.filter((r) => normRole(r.Name) === normRole(name)); return { name, action: hits.length === 1 ? "reuse" : hits.length ? "conflict" : "create", ids: hits.map((h) => h._id), userCount: hits[0]?.UserCount }; });
}
async function ensureRoles(plan) {
  const out = [];
  let live = await listRoles();
  for (const name of plan.roles) {
    let hits = live.filter((r) => normRole(r.Name) === normRole(name));
    if (hits.length > 1) throw new Error(`role "${name}" exists ${hits.length} times (${hits.map((h) => h._id).join(", ")}) — resolve the duplicate by hand first`);
    if (hits.length === 1) { out.push({ name, id: hits[0]._id, action: "reused" }); continue; }
    const cr = await kf.call("POST", `/app_role/2/{acc}/`, { Name: name, _application_id: APP });
    live = await listRoles(); // verify-then-retry: a 5xx create may still have landed
    hits = live.filter((r) => normRole(r.Name) === normRole(name));
    if (!hits.length && cr.status >= 300) {
      const cr2 = await kf.call("POST", `/app_role/2/{acc}/`, { Name: name, _application_id: APP });
      live = await listRoles();
      hits = live.filter((r) => normRole(r.Name) === normRole(name));
      if (!hits.length) throw new Error(`role "${name}" create failed: ${JSON.stringify(errOf(cr2))}`);
    }
    if (hits.length !== 1) throw new Error(`role "${name}": ${hits.length} roles after create`);
    out.push({ name, id: hits[0]._id, action: "created", status: cr.status });
    say(`role ${name} -> ${hits[0]._id} (created)`);
  }
  return out;
}

// ──────────────────────────────────────────────────────────────────────────────────── 3. lists + items
const itemNames = (b) => rows(b).map((x) => (typeof x === "string" ? x : x?.Name ?? x?.Value ?? x?._id)).filter(Boolean);
async function ensureLists(plan, pre, idMap) {
  const out = [];
  for (const l of plan.lists) {
    const p = pre.results.find((r) => r.kind === "list" && r.name === l.name);
    let id = p.id, action = p.action;
    if (action === "create") {
      const cr = await kf.call("POST", `/flow/2/{acc}/list/${Q}`, { Name: l.name, Description: "" });
      id = cr.body?._id;
      if (!id) { // verify-then-retry: the create may have landed despite a non-2xx
        const chk = await kf.call("GET", `/flow/2/{acc}/list/${p.id}${Q}`);
        if (chk.status === 200 && chk.body?._application_id === APP) id = p.id;
        else throw new Error(`list ${l.name} create failed: ${JSON.stringify(errOf(cr))}`);
      }
      if (id !== l.gen) say(`! list ${l.name}: server id ${id} (expected ${l.gen}) — mapped in id-map`);
      idMap.genToServer[l.gen] = id; writeIdMap(idMap);
      action = "created";
    } else idMap.genToServer[l.gen] = id;
    if (l.items.length > 50) throw new Error(`list ${l.name} has ${l.items.length} items; POST …/items REPLACES the set, so it must go in one call (≤ 50 verified)`);
    let put = await kf.call("POST", `/flow/2/{acc}/list/${id}/items`, { ListItems: l.items });
    let back = await kf.call("GET", `/flow/2/{acc}/list/${id}/items${Q}`);
    if (!sameSet(itemNames(back.body), l.items)) { // replace semantics make a re-POST safe; one retry, then fail
      put = await kf.call("POST", `/flow/2/{acc}/list/${id}/items`, { ListItems: l.items });
      back = await kf.call("GET", `/flow/2/{acc}/list/${id}/items${Q}`);
    }
    const ok = sameSet(itemNames(back.body), l.items);
    out.push({ name: l.name, id, action, items: l.items.length, readBack: itemNames(back.body).length, ok, ...(ok ? {} : { post: errOf(put) }) });
    if (!ok) throw new Error(`list ${l.name} (${id}): items did not read back (${itemNames(back.body).length}/${l.items.length})`);
  }
  writeIdMap(idMap);
  return out;
}

// ───────────────────────────────────────────────────────────────────────────────────────── 4. flows
const EXPECTED_ERR = [/^board page /]; // M3: the guard blocks the Kanban page POST by design (Custom UI)
async function applyFlows(plan, listIds) {
  const runs = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    say(`applyIR attempt ${attempt} (automations [], pages [], permissions [] — grants follow in step 7)`);
    const out = await applyInto(plan.flowIr, { stateDir: STATE, allowRolePut: false, skipListItems: new Set(listIds) });
    if (!out.report) return { ok: false, validation: out.validation, runs };
    const rep = out.report;
    const expected = (rep.errors || []).filter((e) => EXPECTED_ERR.some((re) => re.test(e)));
    const errors = (rep.errors || []).filter((e) => !expected.includes(e));
    runs.push({ attempt, created: rep.created, published: rep.published?.length, skipped: rep.skipped?.length, roles: rep.roles, errors, expectedErrors: expected, blocked: rep.blocked, comparisonsPatched: rep.comparisonsPatched, listItems: rep.listItems?.length, verified: rep.verified?.nestedInApp, validationWarnings: rep.validationWarnings });
    if (!errors.length) return { ok: true, runs };
    say(`applyIR attempt ${attempt}: ${errors.length} error(s)${attempt === 1 ? " — re-running once (M4: publish order / transient; published flows are hash-skipped)" : ""}`);
    errors.forEach((e) => say("   ", e));
  }
  return { ok: false, runs };
}
async function readBackFlows(plan) {
  const idMap = readIdMap();
  const res = await pMap(plan.flows, 4, async (f) => {
    const id = idMap.genToServer[f.gen];
    if (!id) return { name: f.name, ok: false, reason: "no server id in id-map" };
    const g = await kf.call("GET", `/flow/2/{acc}/${f.family}/${id}${Q}`);
    const ok = g.status === 200 && g.body?._application_id === APP && g.body?.Name === f.name;
    return { name: f.name, id, status: g.body?.Status, ok, ...(ok ? {} : { reason: g.status === 200 ? `owner ${g.body?._application_id}, name "${g.body?.Name}"` : JSON.stringify(errOf(g)) }) };
  });
  return { ok: res.every((r) => r.ok), flows: res };
}

// ─────────────────────────────────────────────────────────────────────── 5 + 6. step perms (C3) + publish
async function stepPerms(plan) {
  const idMap = readIdMap();
  const out = [];
  for (const p of plan.processes) {
    const id = idMap.genToServer[p.gen] || p.gen;
    const fix = await fixStepPerms(id, { publish: false, fixComparisons: true, backupDir: join(STATE, "backups") });
    const before = await stepPermsStatus(id);
    const gate = [];
    if (fix.error) gate.push(`fixStepPerms: ${fix.error}`);
    if (!(before.backrefs > 0)) gate.push("0 Column::Permission back-refs");
    if (before.backrefs < before.permissions) gate.push(`back-refs ${before.backrefs} < Permission entities ${before.permissions}`);
    if (before.booleanComparisons) gate.push(`${before.booleanComparisons} Boolean-category comparison node(s) left`);
    if (before.permissions < p.permissions) gate.push(`live Permission entities ${before.permissions} < compiled ${p.permissions}`);
    if (before.conditions?.length !== p.conditions.length) gate.push(`conditions live ${before.conditions?.length} vs IR ${p.conditions.length}`);
    let publish = null, after = null;
    if (!gate.length) {
      publish = (await kf.call("POST", `/metadata/2/{acc}/process/${id}/publish`, {})).status;
      after = await stepPermsStatus(id);
      if (publish >= 300) gate.push(`publish ${publish}`);
      else if (after.backrefs < after.permissions) gate.push(`after publish: back-refs ${after.backrefs} < ${after.permissions}`);
    }
    const row = { process: id, compiled: p.permissions, fix, before, publish, after, ok: !gate.length, gate };
    out.push(row);
    say(`step perms ${id}: ${before.backrefs}/${before.permissions} linked, cmp fixed ${fix.cmpFixed ?? 0}, publish ${publish ?? "-"} ${gate.length ? "FAIL " + gate.join("; ") : "ok"}`);
    if (gate.length) throw Object.assign(new Error(`C3 gate failed on ${id}: ${gate.join("; ")}`), { partial: out });
  }
  return out;
}

// ──────────────────────────────────────────────────────────────────────────── 7 + 8. grants (I2) + audit
function grantTargets(plan, roleIds) {
  const idMap = readIdMap();
  return plan.grants.map((g) => ({ ...g, flow: idMap.genToServer[g.gen] || g.gen, roleId: roleIds[g.role] }));
}
const reportCache = new Map(), formviewCache = new Map();
async function reportsOf(family, flow) {
  if (!reportCache.has(flow)) { const r = await kf.call("GET", `/flow/2/{acc}/${family}/${flow}/report${Q}&page_size=200&page_number=1`); reportCache.set(flow, r.status === 200 ? rows(r.body) : []); }
  return reportCache.get(flow);
}
async function formviewsOf(flow) {
  if (!formviewCache.has(flow)) { const r = await kf.call("GET", `/flow/2/{acc}/form/${flow}/formview/${Q}`); formviewCache.set(flow, r.status === 200 ? rows(r.body) : []); }
  return formviewCache.get(flow);
}
async function grantOne(t) {
  const member = (Role, Permission) => [{ _id: t.roleId, Name: t.role, _application_id: APP, Role, Permission, Kind: "AppRole" }];
  const res = { role: t.role, model: t.model, flow: t.flow };
  res.member = (await kf.call("POST", `/flow/2/{acc}/${t.family}/${t.flow}/member/batch${Q}`, member(t.Role, t.Permission), { retries: 6 })).status;
  res.reports = [];
  for (const rep of await reportsOf(t.family, t.flow)) res.reports.push({ id: rep._id, status: (await kf.call("POST", `/flow/2/{acc}/${t.family}/${t.flow}/report/${rep._id}/member/batch${Q}`, member("Member", ["View"]), { retries: 6 })).status });
  res.formviews = [];
  if (t.family === "form") for (const fv of await formviewsOf(t.flow)) res.formviews.push({ id: fv._id, status: (await kf.call("POST", `/flow/2/{acc}/form/${t.flow}/formview/${fv._id}/member/batch${Q}`, member("Viewer", []), { retries: 6 })).status });
  res.ok = res.member < 300 && res.reports.every((r) => r.status < 300) && res.formviews.every((r) => r.status < 300);
  return res;
}
async function grantAll(targets) {
  const out = [];
  for (const [i, t] of targets.entries()) { // SEQUENTIAL: parallel member writes 423 on the access-control mutex
    const r = await grantOne(t);
    out.push(r);
    if (!r.ok || (i + 1) % 25 === 0) say(`grant ${i + 1}/${targets.length} ${t.role} -> ${t.model}: member ${r.member}${r.ok ? "" : " FAILED " + JSON.stringify(r)}`);
  }
  return out;
}
async function auditGrants(targets, plan, roleIds) {
  const ourRoleIds = new Set(Object.values(roleIds));
  const byFlow = new Map();
  for (const t of targets) { if (!byFlow.has(t.flow)) byFlow.set(t.flow, { family: t.family, want: [] }); byFlow.get(t.flow).want.push(t); }
  // flows with no IR grant still get their members read (a role there would be unexpected)
  const idMap = readIdMap();
  for (const f of plan.flows) { const id = idMap.genToServer[f.gen] || f.gen; if (!byFlow.has(id)) byFlow.set(id, { family: f.family, want: [] }); }
  const mismatches = [], unverifiable = [];
  let checked = 0;
  for (const [flow, { family, want }] of byFlow) {
    const m = await kf.call("GET", `/flow/2/{acc}/${family}/${flow}/member${Q}&page_size=200&page_number=1`);
    if (m.status !== 200) { unverifiable.push({ flow, what: "members", ...errOf(m) }); continue; }
    const have = new Map(rows(m.body).filter((x) => x.Kind === "AppRole").map((x) => [x._id, x]));
    for (const t of want) {
      checked++;
      const h = have.get(t.roleId);
      if (!h) mismatches.push({ ...pick(t), problem: "missing member" });
      else if (h.Role !== t.Role || !sameSet(h.Permission || [], t.Permission)) mismatches.push({ ...pick(t), problem: `member is ${h.Role} ${JSON.stringify(h.Permission)}, expected ${t.Role} ${JSON.stringify(t.Permission)}` });
    }
    for (const [rid, h] of have) if (ourRoleIds.has(rid) && !want.some((t) => t.roleId === rid)) mismatches.push({ flow, role: h.Name, problem: `unexpected member ${h.Role} ${JSON.stringify(h.Permission)} (not in permissions[])` });
    for (const rep of await reportsOf(family, flow)) {
      const rm = await kf.call("GET", `/flow/2/{acc}/${family}/${flow}/report/${rep._id}/member${Q}&page_size=200&page_number=1`);
      if (rm.status !== 200) { unverifiable.push({ flow, what: `report ${rep._id}`, ...errOf(rm) }); continue; }
      const rh = new Map(rows(rm.body).filter((x) => x.Kind === "AppRole").map((x) => [x._id, x]));
      for (const t of want) { const h = rh.get(t.roleId); if (!h || !(h.Permission || []).includes("View")) mismatches.push({ ...pick(t), problem: `report ${rep._id}: ${h ? "no View" : "missing"}` }); }
    }
  }
  return { checked, flows: byFlow.size, mismatches, unverifiable };
  function pick(t) { return { role: t.role, model: t.model, flow: t.flow }; }
}

// ────────────────────────────────────────────────────────────────────────────────── 9. API user in roles
async function apiUser() {
  const v = await kf.call("GET", `/user/2/{acc}/api/verify`);
  if (v.status === 200 && v.body?.User?._id) return { _id: v.body.User._id, Name: v.body.User.Name, Kind: "User", source: "api/verify" };
  const idMap = readIdMap();
  const any = Object.values(idMap.genToServer).find((id) => /^PG_/.test(id));
  if (any) for (const fam of ["form", "process", "case"]) { const g = await kf.call("GET", `/flow/2/{acc}/${fam}/${any}${Q}`); if (g.body?._created_by?._id) return { ...g.body._created_by, source: `_created_by of ${any}` }; }
  throw new Error(`cannot resolve the API user: ${JSON.stringify(errOf(v))}`);
}
const memberIds = (b) => (b?.Members ?? b?.Users ?? []).map((m) => m._id);
async function roleMembership(roleIds, user, { write }) {
  const out = [];
  for (const [name, id] of Object.entries(roleIds)) {
    const get = async () => (await kf.call("GET", `/app_role/2/{acc}/${id}${Q}`)).body;
    let r = await get(), landed = memberIds(r).includes(user._id), attempts = 0, lastPut = null;
    while (write && !landed && attempts < 3) {
      attempts++;
      lastPut = (await kf.call("PUT", `/app_role/2/{acc}/${id}${Q}`, { Name: name, _application_id: APP, Users: [...(r?.Members ?? r?.Users ?? []).filter((m) => m._id !== user._id).map((m) => ({ _id: m._id, Name: m.Name, Kind: m.Kind ?? "User" })), { _id: user._id, Name: user.Name, Kind: "User" }] })).status; // merge: never drop existing members
      await sleep(1200);
      r = await get(); // verify-then-retry
      landed = memberIds(r).includes(user._id);
    }
    out.push({ role: name, id, member: landed, userCount: r?.UserCount, attempts, ...(lastPut ? { put: lastPut } : {}) });
  }
  return out;
}

// ───────────────────────────────────────────────────────────────────────────────────────────── modes
function printPlan(plan, pre, roles, members, user) {
  const count = (arr, k) => arr.reduce((m, x) => ((m[x[k]] = (m[x[k]] || 0) + 1), m), {});
  const act = (kind) => (pre ? count(pre.results.filter((r) => (kind === "list" ? r.kind === "list" : r.kind !== "list")), "action") : { "create-or-update (offline)": kind === "list" ? plan.lists.length : plan.flows.length });
  console.log(`\nPLAN — ${MODE}${OFFLINE ? " (offline)" : ""} — app ${APP} — IR ${IR_PATH.replace(ROOT + "/", "")} #${plan.irHash}`);
  console.log(`  stripped for apply: automations ${plan.stripped.automations} (C2; integration_notes ${plan.stripped.integration_notes} stay documentation), pages ${plan.stripped.pages}`);
  console.log(`  roles (${plan.roles.length}): ${roles ? roles.map((r) => `${r.name}=${r.action}${r.ids.length ? "(" + r.ids.join(",") + ")" : ""}`).join(", ") : plan.roles.join(", ") + " — reuse by normalised name or create"}`);
  console.log(`  lists (${plan.lists.length}, ${plan.lists.reduce((n, l) => n + l.items.length, 0)} items): ${JSON.stringify(act("list"))}`);
  console.log(`  flows (${plan.flows.length}: ${JSON.stringify(count(plan.flows, "flowType"))}): ${JSON.stringify(act("flow"))}`);
  for (const f of plan.flows) { const r = pre?.results.find((x) => x.kind !== "list" && x.name === f.name); console.log(`    ${(r?.action || "create|update").padEnd(9)} ${f.family.padEnd(7)} ${r?.id || f.gen}${r?.reason ? "  ← " + r.reason : ""}`); }
  const lc = pre?.conflicts.filter((c) => c.kind === "list") || [];
  for (const c of lc) console.log(`    conflict list    ${c.id}  ← ${c.reason}`);
  console.log(`  step permissions (C3 targets; Permission entities / Mandatory / conditions):`);
  for (const p of plan.processes) console.log(`    ${p.gen.padEnd(26)} ${String(p.permissions).padStart(5)} / ${p.mandatory} / ${p.conditions.join("; ") || "-"}`);
  const byFam = count(plan.grants.map((g) => ({ k: `${g.family}:${g.Role}${JSON.stringify(g.Permission)}` })), "k");
  console.log(`  grants (${plan.grants.length}, sequential, then audited): ${JSON.stringify(byFam)}`);
  console.log(`    per role: ${JSON.stringify(count(plan.grants, "role"))}`);
  console.log(`  members: API user ${user ? `${user.Name} (${user._id}, via ${user.source})` : "(resolved at apply: GET /user/2/{acc}/api/verify)"} -> all ${plan.roles.length} roles${members ? `; already member of ${members.filter((m) => m.member).length}/${members.length}` : ""}`);
  if (pre) console.log(`  pre-flight: ${pre.accountFlows} account flows scanned; ${pre.conflicts.length} conflict(s)${pre.conflicts.length ? " — --apply would ABORT" : ""}; ${pacing.requests} GET(s), ${pacing.challenges} rate-limit challenge(s)`);
  console.log(`  no writes performed.\n`);
}

async function main() {
  const ir = JSON.parse(readFileSync(IR_PATH, "utf8"));
  const plan = buildPlan(ir);

  if (MODE === "dry-run") {
    if (OFFLINE) { if (args.includes("--json")) console.log(JSON.stringify(stripPlan(plan), null, 1)); else printPlan(plan); return 0; }
    const idMap = readIdMap();
    const pre = await preflight(plan, idMap);
    const roles = await planRoles(plan);
    const user = await apiUser().catch(() => null);
    const roleIds = Object.fromEntries(roles.filter((r) => r.ids.length === 1).map((r) => [r.name, r.ids[0]]));
    const members = user ? await roleMembership(roleIds, user, { write: false }) : null;
    if (args.includes("--json")) console.log(JSON.stringify({ plan: stripPlan(plan), preflight: pre, roles, members, user }, null, 1));
    else printPlan(plan, pre, roles, members, user);
    return pre.conflicts.length || roles.some((r) => r.action === "conflict") ? 2 : 0;
  }

  if (MODE === "audit") {
    const live = await listRoles();
    const roleIds = Object.fromEntries(plan.roles.map((n) => [n, live.find((r) => normRole(r.Name) === normRole(n))?._id]).filter(([, v]) => v));
    const missingRoles = plan.roles.filter((n) => !roleIds[n]);
    const user = await apiUser();
    const members = await roleMembership(roleIds, user, { write: false });
    const steps = [];
    for (const p of plan.processes) steps.push({ compiled: p.permissions, ...(await stepPermsStatus(readIdMap().genToServer[p.gen] || p.gen)) });
    const audit = await auditGrants(grantTargets(plan, roleIds).filter((t) => t.roleId), plan, roleIds);
    const ok = !missingRoles.length && members.every((m) => m.member) && steps.every((s) => s.backrefs > 0 && s.backrefs >= s.permissions && !s.booleanComparisons) && !audit.mismatches.length;
    const res = { mode: "audit", at: new Date().toISOString(), app: APP, ok, missingRoles, members, stepPerms: steps, grants: audit };
    console.log(JSON.stringify(res, null, 1));
    if (flag("--report")) writeFileSync(REPORT, JSON.stringify(res, null, 1) + "\n");
    return ok ? 0 : 1;
  }

  // ───────────── --apply
  const report = { mode: "apply", startedAt: new Date().toISOString(), app: APP, ir: IR_PATH.replace(ROOT + "/", ""), irHash: plan.irHash, stateDir: STATE.replace(ROOT + "/", ""), stripped: plan.stripped, steps: {}, ok: false };
  const save = () => { report.finishedAt = new Date().toISOString(); report.pacing = pacing; writeFileSync(REPORT, JSON.stringify(report, null, 1) + "\n"); };
  try {
    const idMap = readIdMap();
    say("1/10 pre-flight (exact ids + account-wide names)");
    const pre = await preflight(plan, idMap);
    report.steps.preflight = { accountFlows: pre.accountFlows, create: pre.results.filter((r) => r.action === "create").length, update: pre.results.filter((r) => r.action === "update").length, conflicts: pre.conflicts };
    if (pre.conflicts.length) {
      pre.conflicts.forEach((c) => console.error(`ABORT (I6): ${c.kind} "${c.name}": ${c.reason}`));
      throw new Error(`pre-flight: ${pre.conflicts.length} id/name conflict(s); nothing was written`);
    }
    for (const r of pre.results) if (r.action === "update" && r.kind !== "list") idMap.genToServer[plan.flows.find((f) => f.name === r.name).gen] = r.id;
    writeIdMap(idMap);

    say("2/10 roles");
    const roles = await ensureRoles(plan);
    report.steps.roles = roles;
    const roleIds = Object.fromEntries(roles.map((r) => [r.name, r.id]));

    say("3/10 lists + items");
    report.steps.lists = await ensureLists(plan, pre, idMap);

    say("4/10 flows via applyIR (reuse app)");
    const fl = await applyFlows(plan, report.steps.lists.map((l) => l.id));
    report.steps.flows = fl;
    if (!fl.ok) throw new Error(fl.validation ? `IR validation failed: ${fl.validation.errors.map((e) => e.code).join(", ")}` : `applyIR left ${fl.runs.at(-1).errors.length} error(s) after the re-run`);
    const rb = await readBackFlows(plan);
    report.steps.flowReadBack = rb;
    if (!rb.ok) throw new Error(`flow read-back: ${rb.flows.filter((f) => !f.ok).map((f) => `${f.name} (${f.reason})`).join("; ")}`);

    say("5-6/10 step permissions (C3) + comparison fix, read back, publish");
    try { report.steps.stepPerms = await stepPerms(plan); } catch (e) { report.steps.stepPerms = e.partial; throw e; }

    say("7/10 grants (sequential)");
    const targets = grantTargets(plan, roleIds);
    const g = await grantAll(targets);
    report.steps.grants = { total: g.length, ok: g.filter((x) => x.ok).length, failed: g.filter((x) => !x.ok) };

    say("8/10 grant audit (read back)");
    let audit = await auditGrants(targets, plan, roleIds);
    const firstMismatches = audit.mismatches.length;
    if (audit.mismatches.length) {
      // regrant only the IR pairs; an "unexpected member" (no model) is reported, never removed by this runner
      const again = targets.filter((t) => audit.mismatches.some((m) => m.model && m.flow === t.flow && m.role === t.role));
      say(`   ${audit.mismatches.length} mismatch(es) — sequential regrant of ${again.length} pair(s), then re-audit`);
      report.steps.regrant = await grantAll(again);
      audit = await auditGrants(targets, plan, roleIds);
    }
    report.steps.audit = { ...audit, firstPassMismatches: firstMismatches };

    say("9/10 API user -> every IR role");
    const user = await apiUser();
    const members = await roleMembership(roleIds, user, { write: true });
    report.steps.members = { user: { _id: user._id, Name: user.Name, source: user.source }, roles: members };

    const problems = [];
    if (audit.mismatches.length) problems.push(`${audit.mismatches.length} grant mismatch(es) after the regrant pass`);
    if (audit.unverifiable.length) report.warnings = [`${audit.unverifiable.length} member list(s) could not be read back (see steps.audit.unverifiable)`];
    if (members.some((m) => !m.member)) problems.push(`API user missing from ${members.filter((m) => !m.member).map((m) => m.role).join(", ")}`);
    report.ok = !problems.length;
    report.problems = problems;
    say(`10/10 report -> ${REPORT.replace(ROOT + "/", "")} ${report.ok ? "OK" : "PROBLEMS: " + problems.join("; ")}`);
  } catch (e) {
    report.error = String(e.message || e);
    console.error(`FAILED: ${report.error}`);
  }
  save();
  return report.ok ? 0 : 1;
}
function stripPlan(plan) { const { applyIr, flowIr, ...rest } = plan; return rest; }

process.exit(await main().catch((e) => { console.error(`FAILED: ${e.message || e}`); return 1; }));
