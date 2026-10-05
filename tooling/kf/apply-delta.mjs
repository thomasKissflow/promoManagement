#!/usr/bin/env node
// Phase 5 targeted ADDITIVE runner: applies the difference between the IR that is live (v1, commit 4d2ee72) and the
// current IR (runs/current/app-spec.json) to Promotion_Management_POC_A00, touching ONLY what changed.
// Why not `apply-v1.mjs --apply`: a full re-apply re-POSTs all 55 list item sets, re-publishes every process,
// re-runs the Dispute caseflow swap and re-POSTs all 212 grants (hundreds of writes under the tenant's Cloudflare
// limit). This runner writes only: new list shells + their items, grown list item sets, and the changed flows'
// drafts (then C3 back-refs, publish, read back).
//
// usage
//   node tooling/kf/apply-delta.mjs --offline      offline plan: gates + entity diff, no network
//   node tooling/kf/apply-delta.mjs                online dry run (DEFAULT): the offline plan + read-only GETs
//   node tooling/kf/apply-delta.mjs --apply        write, then read back; report → runs/current/apply-delta-report.json
//   options  --base-ref <git ref>  the live IR (default 4d2ee72, "apply: v1 live")   --ir <spec>   --state <dir>
//            --gap <ms> request spacing (default 3000)   --report <file>
//
// Gates (offline, before any write; any failure aborts with nothing written):
//   • same flows, roles, grants (permissions[]), workflows and board statuses; every live field unchanged (id, type,
//     required, section, list, reference, formula), new fields only; every live list's items a prefix of the new set
//   • the engine rebuild of the BASE IR hashes to apply-state.json's manifest for every flow (proves the base is
//     exactly what was published), and the rebuild of the NEW IR differs only for the flows with new fields
//   • per changed flow the entity diff is append-only: new entities, and arrays that only gain ids. No entity removed,
//     no scalar changed.
// Write path per changed flow (3-way merge, so live-only state such as the C3 back-refs and the comparison fix is
// kept): GET draft → backup → merge (base, new, live) → engine hygiene check → PUT draft → processes: fixStepPerms
// (C3 back-refs + comparison fix) and a gate read-back → publish → read back (draft entities + resolved fields).
// Idempotent: a re-run finds the entities already live and skips the PUT; lists are compared before any POST.
// Never deletes; never touches roles, grants, the caseflow, pages, nav or unchanged flows.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { APP, fixStepPerms, stepPermsStatus } from "./apply-ir.mjs";
import { client } from "./client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { normalizeIR, buildApp } = await import(join(ROOT, "engine", "builders.mjs"));
const { checkHygiene } = await import(join(ROOT, "engine", "validators.mjs"));

const EXPECTED_APP = "Promotion_Management_POC_A00";
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const MODE = args.includes("--apply") ? "apply" : "dry-run";
const OFFLINE = args.includes("--offline");
if (OFFLINE && MODE === "apply") { console.error("--offline is for the dry run only"); process.exit(2); }
const BASE_REF = flag("--base-ref") || "4d2ee72";
const IR_PATH = resolve(flag("--ir") || join(ROOT, "runs/current/app-spec.json"));
const STATE = resolve(flag("--state") || join(ROOT, "runs/current/apply-state"));
const REPORT = resolve(flag("--report") || join(ROOT, "runs/current/apply-delta-report.json"));
const GAP_MS = Number(flag("--gap") || 3000), COOL_MS = 30000, MAX_CHALLENGES = 4;
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (x) => JSON.stringify(x);
const eq = (a, b) => J(a) === J(b);
const blobHash = (b) => createHash("sha1").update(JSON.stringify(b)).digest("hex").slice(0, 16); // = engine/client.mjs
function remap(blob, genToServer) { // = engine/client.mjs remap (longest gen id first)
  let s = JSON.stringify(blob);
  for (const [gen, srv] of Object.entries(genToServer).sort((a, b) => b[0].length - a[0].length)) if (gen && srv && gen !== srv) s = s.split(gen).join(srv);
  return JSON.parse(s);
}

// ── pacing: every request (this file, client.mjs and apply-ir.mjs's engine client all use global fetch) ─────────
const pacing = { requests: 0, challenges: 0, consecutive: 0 };
if (!OFFLINE) {
  const realFetch = globalThis.fetch;
  let nextStart = 0, chain = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    const slot = chain.then(async () => {
      if (pacing.consecutive >= MAX_CHALLENGES) throw new Error(`Cloudflare challenge ${pacing.consecutive}x in a row: stopping (re-run later; the runner is idempotent)`);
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
      console.error(`   ! Cloudflare challenge (${pacing.consecutive}) — pausing ${(COOL_MS * pacing.consecutive) / 1000}s`);
    } else pacing.consecutive = 0;
    return res;
  };
}
const kf = OFFLINE ? null : client();
const Q = `?_application_id=${APP}`;
const errOf = (r) => ({ status: r?.status, type: r?.body?.type, message: String(r?.body?.en_message || r?.body?.message || (typeof r?.body === "string" ? r.body : "")).slice(0, 200) });
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
const itemNames = (b) => rows(b).map((x) => (typeof x === "string" ? x : x?.Name ?? x?.Value ?? x?._id)).filter(Boolean);

// ── the two IRs, exactly as apply-v1 → applyInto → applyIR build them ────────────────────────────────────────
function flowIrOf(ir) {
  const x = structuredClone(ir);
  x.automations = []; x.pages = []; delete x.integration_notes; x.permissions = [];
  return normalizeIR({ ...x, app: { ...(x.app || {}), id: APP } });
}
const artifactsOf = (ir) => buildApp(flowIrOf(ir), { pageMode: "none" }).artifacts;
const famOf = (ft) => (ft === "Process" ? "process" : ft === "Case" || ft === "Board" ? "case" : "form");
const fieldKey = (f) => J({ id: f.id, name: f.name, type: f.type, required: !!f.required, section: f.section ?? null, ref: f.ref ?? null, referredList: f.referredList ?? null, formula: f.formula ?? null, lookup: f.lookup ?? null });

function irGates(base, next) {
  const problems = [];
  const names = (a) => (a || []).map((x) => x.name).sort();
  if (!eq(names(base.forms), names(next.forms))) problems.push("the set of flows changed");
  if (!eq((base.roles || []).map((r) => r.name ?? r), (next.roles || []).map((r) => r.name ?? r))) problems.push("roles changed");
  if (!eq(base.permissions, next.permissions)) problems.push("permissions[] (grants) changed");
  const fieldAdds = [];
  for (const bf of base.forms) {
    const nf = next.forms.find((f) => f.name === bf.name);
    if (!nf) continue;
    for (const k of ["flowType", "workflow", "statuses", "transitions", "id"]) if (!eq(bf[k], nf[k])) problems.push(`${bf.name}: ${k} changed`);
    const nById = new Map(nf.fields.map((f) => [f.id, f]));
    for (const f of bf.fields) { const n = nById.get(f.id); if (!n) problems.push(`${bf.name}: field ${f.id} removed`); else if (fieldKey(f) !== fieldKey(n)) problems.push(`${bf.name}: field ${f.id} changed`); }
    const baseIds = new Set(bf.fields.map((f) => f.id));
    const added = nf.fields.filter((f) => !baseIds.has(f.id));
    if (added.some((f) => f.required)) problems.push(`${bf.name}: a new field is required (${added.filter((f) => f.required).map((f) => f.id)})`);
    if (added.some((f) => f.formula || f.type === "SequenceNumber")) problems.push(`${bf.name}: a new field is a formula or SequenceNumber`);
    // appended: every new field sits after the last live field of its own section (layout rows stay put)
    for (const f of added) {
      const sec = f.section ?? null, iNew = nf.fields.indexOf(f);
      const lastLive = Math.max(...nf.fields.map((x, i) => (baseIds.has(x.id) && (x.section ?? null) === sec ? i : -1)));
      if (iNew < lastLive) problems.push(`${bf.name}: new field ${f.id} is not appended after its section's live fields`);
    }
    if (added.length) fieldAdds.push({ flow: bf.name, fields: added.map((f) => `${f.id}:${f.type}${f.section ? ` [${f.section}]` : ""}${f.referredList ? ` <${f.referredList}>` : ""}`) });
  }
  const listOps = [];
  for (const nl of next.lists) {
    const bl = base.lists.find((l) => l.name === nl.name);
    if (!bl) { listOps.push({ list: nl.name, op: "create", items: nl.items }); continue; }
    if (eq(bl.items, nl.items)) continue;
    if (!eq(nl.items.slice(0, bl.items.length), bl.items)) problems.push(`list ${nl.name}: items are not an append-only extension`);
    else listOps.push({ list: nl.name, op: "append", add: nl.items.slice(bl.items.length), items: nl.items });
  }
  for (const bl of base.lists) if (!next.lists.some((l) => l.name === bl.name)) problems.push(`list ${bl.name} removed`);
  return { problems, fieldAdds, listOps };
}

// entity-level diff of one flow's remapped blobs: new entities, arrays that only gain ids; anything else is refused
function entityDiff(oldB, newB) {
  const added = [], changed = [], refused = [];
  for (const id of Object.keys(newB)) {
    if (id === "Root") continue;
    if (!(id in oldB)) { added.push(id); continue; }
    if (eq(oldB[id], newB[id])) continue;
    const o = oldB[id], n = newB[id], keys = [];
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) {
      if (eq(o[k], n[k])) continue;
      if (Array.isArray(n[k]) && (o[k] === undefined || Array.isArray(o[k]))) {
        const oa = o[k] || [], rem = oa.filter((x) => !n[k].includes(x));
        if (rem.length) refused.push(`${id}.${k} loses ${J(rem)}`);
        else keys.push({ key: k, add: n[k].filter((x) => !oa.includes(x)) });
      } else refused.push(`${id}.${k}: ${J(o[k])} → ${J(n[k])}`);
    }
    changed.push({ id, kind: n.Kind, keys });
  }
  for (const id of Object.keys(oldB)) if (id !== "Root" && !(id in newB)) refused.push(`${id} removed`);
  return { added, changed, refused };
}

// 3-way merge onto the LIVE draft: add new entities, append the new ids to live arrays, keep every live-only key
// array union by VALUE: LookupField entries are objects, so includes() never matched them and a re-run duplicated them
const union = (live = [], add = []) => { const seen = new Set(live.map((x) => J(x))); return [...live, ...add.filter((x) => !seen.has(J(x)))]; };
function merge3(diff, newB, live) {
  const out = structuredClone(live), conflicts = [];
  for (const id of diff.added) {
    if (!(id in out)) { out[id] = structuredClone(newB[id]); continue; }
    const l = out[id]; // re-run: already there (fixStepPerms may have added back-refs) — union arrays, check scalars
    for (const [k, v] of Object.entries(newB[id])) {
      if (Array.isArray(v)) l[k] = union(l[k], v);
      else if (!eq(l[k], v)) conflicts.push(`${id}.${k}: live ${J(l[k])} vs new ${J(v)}`);
    }
  }
  for (const c of diff.changed) {
    const l = out[c.id];
    if (!l) { conflicts.push(`${c.id}: missing on the live draft`); continue; }
    for (const { key, add } of c.keys) l[key] = union(l[key], add);
  }
  // every id appended to an array must exist in the merged blob
  const dangling = [];
  for (const c of diff.changed) for (const { key, add } of c.keys) for (const x of add) if (typeof x === "string" && !(x in out)) dangling.push(`${c.id}.${key} → ${x}`);
  for (const id of diff.added) for (const [k, v] of Object.entries(newB[id])) if (/::/.test(k) && Array.isArray(v)) for (const x of v) if (typeof x === "string" && !(x in out)) dangling.push(`${id}.${k} → ${x}`);
  return { merged: out, conflicts, dangling };
}

const idMapFile = join(STATE, "id-map.json"), manifestFile = join(STATE, "apply-state.json");
const slugId = (name) => `${String(name).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_")}_A00`;
const readIdMap = () => JSON.parse(readFileSync(idMapFile, "utf8"));

async function main() {
  if (APP !== EXPECTED_APP) throw new Error(`.env KF_APP_ID is ${APP}; this runner only targets ${EXPECTED_APP}`);
  const next = JSON.parse(readFileSync(IR_PATH, "utf8"));
  const base = JSON.parse(execFileSync("git", ["show", `${BASE_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
  const report = { mode: MODE + (OFFLINE ? " (offline)" : ""), startedAt: new Date().toISOString(), app: APP, baseRef: BASE_REF, ir: IR_PATH.replace(ROOT + "/", ""), gap: GAP_MS, ok: false, steps: {} };
  const save = () => { report.finishedAt = new Date().toISOString(); report.pacing = pacing; if (MODE === "apply" || flag("--report")) writeFileSync(REPORT, JSON.stringify(report, null, 1) + "\n"); };
  try {
    // 1. IR gates
    const g = irGates(base, next);
    report.steps.irGates = g;
    say(`IR gates: ${g.problems.length} problem(s); ${g.fieldAdds.reduce((a, x) => a + x.fields.length, 0)} new field(s) on ${g.fieldAdds.length} flow(s); ${g.listOps.length} list op(s)`);
    if (g.problems.length) throw new Error(`IR gates failed: ${g.problems.join("; ")}`);

    // 2. rebuild both IRs; the base must hash to the live manifest
    const idMap = readIdMap();
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    const genToServer = { ...idMap.genToServer };
    for (const op of g.listOps) { op.gen = next.lists.find((l) => l.name === op.list).id || slugId(op.list); if (!genToServer[op.gen]) genToServer[op.gen] = op.gen; }
    const aOld = artifactsOf(base), aNew = artifactsOf(next);
    const blobFlows = aNew.filter((a) => ["form", "process", "case"].includes(a.type) && a.blob);
    const baseMismatch = [], changedFlows = [];
    for (const a of blobFlows) {
      const o = aOld.find((x) => x.id === a.id);
      const hOld = blobHash(remap(o.blob, idMap.genToServer)), hNew = blobHash(remap(a.blob, genToServer));
      // the manifest holds the base hash, or the new hash once this runner has applied the flow (a re-run verifies it)
      if (manifest[a.id] !== hOld && manifest[a.id] !== hNew) baseMismatch.push(`${a.id}: manifest ${manifest[a.id]} vs base rebuild ${hOld}`);
      if (hNew !== hOld) changedFlows.push({ gen: a.id, server: idMap.genToServer[a.id] || a.id, type: a.type, family: a.type, oldB: remap(o.blob, idMap.genToServer), raw: a.blob, newB: remap(a.blob, genToServer), hNew });
    }
    const caseflowChanged = aNew.filter((a) => a.type === "caseflow").filter((a) => !eq(a.blob, aOld.find((x) => x.id === a.id)?.blob)).map((a) => a.id);
    report.steps.rebuild = { flows: blobFlows.length, baseMatchesManifest: !baseMismatch.length, baseMismatch, changed: changedFlows.map((c) => c.server), caseflowChanged };
    report.steps.rebuild.alreadyApplied = changedFlows.filter((c) => manifest[c.gen] === c.hNew).map((c) => c.server);
    say(`rebuild: base (or this delta) == live manifest for ${blobFlows.length - baseMismatch.length}/${blobFlows.length} flows (${report.steps.rebuild.alreadyApplied.length} already applied); ${changedFlows.length} flow(s) change: ${changedFlows.map((c) => c.server).join(", ")}`);
    if (baseMismatch.length) throw new Error(`the base IR (${BASE_REF}) does not rebuild to what is live: ${baseMismatch.slice(0, 3).join("; ")}`);
    if (caseflowChanged.length) throw new Error(`board statuses would change (${caseflowChanged}); not additive`);
    const withFields = new Set(g.fieldAdds.map((x) => next.forms.find((f) => f.name === x.flow)).map((f) => f.id || slugId(f.name)));
    const unexpected = changedFlows.filter((c) => !withFields.has(c.gen)).map((c) => c.gen);
    if (unexpected.length) throw new Error(`flows change without new fields: ${unexpected.join(", ")}`);

    // 3. entity diff per changed flow
    for (const c of changedFlows) {
      c.diff = entityDiff(c.oldB, c.newB);
      c.permissionsNew = Object.values(c.newB).filter((e) => e?.Kind === "Permission" && e.Activity && e.Column).length;
      c.conditionsNew = Object.values(c.newB).filter((e) => e?.Kind === "Activity" && e["Activity::Expression"]?.length).length;
    }
    report.steps.entityDiff = changedFlows.map((c) => ({ flow: c.server, type: c.type, added: c.diff.added.length, addedByKind: c.diff.added.reduce((m, id) => ((m[c.newB[id].Kind] = (m[c.newB[id].Kind] || 0) + 1), m), {}), changed: c.diff.changed.map((x) => `${x.kind} ${x.id}: ${x.keys.map((k) => `${k.key}+${k.add.length}`).join(", ")}`), refused: c.diff.refused }));
    for (const d of report.steps.entityDiff) say(`  ${d.flow.padEnd(26)} +${d.added} entities ${J(d.addedByKind)}; ${d.changed.length} grown${d.refused.length ? "; REFUSED " + d.refused.join("; ") : ""}`);
    const refused = changedFlows.filter((c) => c.diff.refused.length);
    if (refused.length) throw new Error(`not append-only: ${refused.map((c) => `${c.server}: ${c.diff.refused.slice(0, 3).join("; ")}`).join(" | ")}`);
    if (OFFLINE) { report.ok = true; say("offline plan OK — no network used"); return 0; }

    // 4. lists (live): a new list is created (name checked account-wide), a grown list gets its full new item set
    //    (POST …/items REPLACES, so the live items must be a subset of the new set), then both are read back
    report.steps.lists = [];
    const ex = await kf.call("GET", `/flow/2/{acc}/explore?page_size=200&page_number=1`);
    if (ex.status !== 200 || !Array.isArray(ex.body)) throw new Error(`explore failed: ${J(errOf(ex))}`);
    for (const op of g.listOps) {
      let listId = genToServer[op.gen] || op.gen;
      const row = { list: op.list, op: op.op, id: listId };
      report.steps.lists.push(row);
      const probe = await kf.call("GET", `/flow/2/{acc}/list/${listId}${Q}`);
      const mine = probe.status === 200 && probe.body?._application_id === APP;
      if (probe.status === 200 && !mine) throw new Error(`list id ${listId} is owned by ${probe.body?._application_id}`);
      const clash = ex.body.filter((f) => f.Name === op.list && !(f._id === listId && f._application_id === APP));
      if (clash.length) throw new Error(`list name "${op.list}" is used account-wide by ${clash.map((f) => `${f._id}@${f._application_id}`).join(", ")}`);
      if (!mine && op.op !== "create") throw new Error(`list ${op.list} (${listId}) is not live in ${APP} (GET ${probe.status})`);
      if (!mine) {
        if (MODE !== "apply") { row.action = `would create, then write ${op.items.length} items`; say(`list ${op.list}: ${row.action}`); continue; }
        const cr = await kf.call("POST", `/flow/2/{acc}/list/${Q}`, { Name: op.list, Description: "" });
        let id = cr.body?._id;
        if (!id) { const chk = await kf.call("GET", `/flow/2/{acc}/list/${listId}${Q}`); if (chk.status === 200 && chk.body?._application_id === APP) id = listId; } // a non-2xx create may still have landed
        if (!id) throw new Error(`list ${op.list} create failed: ${J(errOf(cr))}`);
        row.created = cr.status; row.id = listId = id;
        const m = readIdMap(); m.genToServer[op.gen] = id; writeFileSync(idMapFile, JSON.stringify(m, null, 1) + "\n");
        if (id !== genToServer[op.gen]) { // server picked another id: rebuild every changed flow's remap + diff with it
          genToServer[op.gen] = id;
          for (const c of changedFlows) { c.newB = remap(c.raw, genToServer); c.diff = entityDiff(c.oldB, c.newB); c.hNew = blobHash(c.newB); }
          say(`! list ${op.list}: server id ${id} (expected ${op.gen}); remapped`);
        }
      }
      const live = itemNames((await kf.call("GET", `/flow/2/{acc}/list/${listId}/items${Q}`)).body);
      row.liveBefore = live.length;
      const outside = live.filter((x) => !op.items.includes(x));
      if (outside.length) throw new Error(`list ${op.list}: live items outside the new set (${outside.join(", ")}); refusing a REPLACE`);
      if (eq([...live].sort(), [...op.items].sort())) row.action = "already";
      else if (MODE === "apply") {
        const put = await kf.call("POST", `/flow/2/{acc}/list/${listId}/items`, { ListItems: op.items });
        const back = itemNames((await kf.call("GET", `/flow/2/{acc}/list/${listId}/items${Q}`)).body);
        row.action = "written"; row.post = put.status; row.readBack = back.length;
        if (!eq([...back].sort(), [...op.items].sort())) throw new Error(`list ${op.list}: items did not read back (${back.length}/${op.items.length})`);
      } else row.action = `would write ${op.items.length} items (live ${live.length})`;
      row.ok = true;
      say(`list ${op.list} (${listId}): ${row.action}`);
    }

    // 5. flows (live): forms, then the board, then processes
    report.steps.flows = [];
    const order = { form: 0, case: 1, process: 2 };
    for (const c of [...changedFlows].sort((a, b) => order[a.type] - order[b.type])) {
      const row = { flow: c.server, type: c.type };
      report.steps.flows.push(row);
      const draftPath = `/metadata/2/{acc}/${c.family}/${c.server}/draft`;
      const d = await kf.call("GET", draftPath);
      if (d.status !== 200 || !d.body?.Root) throw new Error(`${c.server}: draft unreadable ${J(errOf(d))}`);
      const live = d.body;
      if (MODE === "apply") { const bk = join(STATE, "backups"); mkdirSync(bk, { recursive: true }); writeFileSync(join(bk, `delta-backup-${c.server}-${Date.now()}.json`), J(live)); }
      const { merged, conflicts, dangling } = merge3(c.diff, c.newB, live);
      row.conflicts = conflicts; row.dangling = dangling;
      if (conflicts.length || dangling.length) throw new Error(`${c.server}: merge conflicts ${J(conflicts.slice(0, 3))} dangling ${J(dangling.slice(0, 3))}`);
      const hyg = checkHygiene(merged).filter((i) => i.level === "error");
      row.hygiene = hyg.map((i) => i.code || i.msg);
      if (hyg.length) throw new Error(`${c.server}: hygiene ${J(row.hygiene.slice(0, 3))}`);
      const newFieldIds = c.diff.added.filter((id) => c.newB[id]?.Kind === "Field");
      row.newFields = newFieldIds;
      const already = eq(merged, live);
      row.draft = already ? "already merged" : MODE === "apply" ? "put" : `would PUT (+${c.diff.added.length} entities)`;
      if (MODE !== "apply") { say(`flow ${c.server}: ${row.draft}; new fields ${newFieldIds.join(", ")}`); continue; }
      if (!already) {
        const put = await kf.call("PUT", draftPath, merged);
        row.put = put.status;
        if (put.status >= 300) throw new Error(`${c.server}: draft PUT ${J(errOf(put))}`);
      }
      if (c.type === "process") {
        const fix = await fixStepPerms(c.server, { publish: false, fixComparisons: true, backupDir: join(STATE, "backups") });
        const s = await stepPermsStatus(c.server);
        row.c3 = { fix, before: s };
        const gate = [];
        if (fix.error) gate.push(`fixStepPerms: ${fix.error}`);
        if (!(s.backrefs > 0) || s.backrefs < s.permissions) gate.push(`back-refs ${s.backrefs} < Permission entities ${s.permissions}`);
        if (s.permissions < c.permissionsNew) gate.push(`live Permission entities ${s.permissions} < compiled ${c.permissionsNew}`);
        if (s.booleanComparisons) gate.push(`${s.booleanComparisons} Boolean comparison node(s)`);
        if ((s.conditions?.length ?? 0) !== c.conditionsNew) gate.push(`conditions live ${s.conditions?.length} vs IR ${c.conditionsNew}`);
        if (gate.length) { row.gate = gate; throw new Error(`C3 gate failed on ${c.server}: ${gate.join("; ")}`); }
      }
      const pub = await kf.call("POST", `/metadata/2/{acc}/${c.family}/${c.server}/publish`, {});
      row.publish = pub.status;
      if (pub.status >= 300) throw new Error(`${c.server}: publish ${J(errOf(pub))}`);
      // read back: the draft carries every new entity + field, the resolved (published) field list names the new fields
      const back = (await kf.call("GET", draftPath)).body;
      const missing = c.diff.added.filter((id) => !(id in (back || {})));
      const modelFields = back?.[back.Root]?.["Model::Field"] || [];
      row.readBack = { entitiesMissing: missing.length, fieldsInModel: newFieldIds.filter((f) => modelFields.includes(f)).length, of: newFieldIds.length };
      const rf = await kf.call("GET", `/${c.family}/2/{acc}/${c.server}/fields${Q}`);
      const resolved = new Set(rows(rf.body).map((f) => f?.Id ?? f?._id ?? f?.id).filter(Boolean));
      row.readBack.resolvedFields = rf.status === 200 ? newFieldIds.filter((f) => resolved.has(f)).length : `GET fields ${rf.status}`;
      if (c.type === "process") { const after = await stepPermsStatus(c.server); row.c3.after = after; if (after.backrefs < after.permissions) throw new Error(`${c.server}: after publish back-refs ${after.backrefs} < ${after.permissions}`); }
      if (missing.length || row.readBack.fieldsInModel !== newFieldIds.length) throw new Error(`${c.server}: read-back missing ${missing.length} entities / ${newFieldIds.length - row.readBack.fieldsInModel} fields`);
      const m = JSON.parse(readFileSync(manifestFile, "utf8")); m[c.gen] = c.hNew; writeFileSync(manifestFile, JSON.stringify(m, null, 1) + "\n");
      row.ok = true;
      say(`flow ${c.server}: draft ${row.put ?? "unchanged"}, publish ${pub.status}, new fields ${row.readBack.fieldsInModel}/${newFieldIds.length} in model, ${row.readBack.resolvedFields} resolved${row.c3 ? `, C3 ${row.c3.after.backrefs}/${row.c3.after.permissions} linked` : ""}`);
    }
    report.ok = true;
    say(`${MODE === "apply" ? "applied" : "dry run"} OK — ${pacing.requests} request(s), ${pacing.challenges} challenge(s)`);
  } catch (e) {
    report.error = String(e.message || e);
    console.error(`FAILED: ${report.error}`);
  } finally { save(); }
  return report.ok ? 0 : 1;
}
process.exit(await main().catch((e) => { console.error(`FAILED: ${e.message || e}`); return 1; }));
