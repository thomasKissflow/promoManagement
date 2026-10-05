#!/usr/bin/env node
// Rebase T2.5 live runner: publishes the PG Trade Activity graph (rebase-t21-ir.mjs → app-spec.json) and the PG Activity
// Line fields on Promotion_Management_POC_A00, after the retire procedure (the app's `npm run kf:rebase -- retire`).
//
// usage
//   node tooling/kf/apply-rebase-t25.mjs            DRY RUN (default): the T2.1 offline plan, the open-legacy gate and the
//                                                   live plans, read-only GETs only
//   node tooling/kf/apply-rebase-t25.mjs --apply    write: lists → line form → process graph → grants → read back
//   options  --gap <ms> request spacing (default 2000, never < 1500)   --allow-open  publish with legacy items still open
//
// Order and gates (any failure stops; nothing is ever deleted):
//   0. the T2.1 offline plan must report 0 problems (IR gates, engine validation, graph checks, replace plan)
//   1. no legacy PG Promotion item may still be in progress (running items pick up a republished graph, probe P7/T2.1)
//   2. lists: the 10 new PG lists created and written, the PG Promotion Origin append; each read back
//   3. PG Activity Line: append-only merge of the live draft (new fields + the two relabels), PUT, publish, read back
//   4. PG Trade Activity: the replace plan on the REAL live draft (0 problems), backup, PUT, fixStepPerms (C3 back-refs,
//      function/comparison fixes, publish), read back: every stage step present, permission back-refs, the model name
//   5. grants: GRANT_CHANGES (Approver edits lines, Executive edits activities) through the member batch
//   6. apply-state.json: the two flows' new blob hashes; report → runs/promotion-governance/apply-rebase-t25-report.json
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";
import { offlinePlan, planReplace, blobHash } from "./apply-rebase-t21.mjs";
import { fixStepPerms, stepPermsStatus } from "./apply-ir.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { flowGrant } = await import(join(ROOT, "engine", "client.mjs"));
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const APPLY = args.includes("--apply");
const GAP_MS = Math.max(1500, Number(flag("--gap") || 2000));
const IR_PATH = resolve(join(ROOT, "runs/promotion-governance/app-spec.json"));
const STATE = resolve(join(ROOT, "runs/promotion-governance/apply-state"));
const REPORT = resolve(join(ROOT, "runs/promotion-governance/apply-rebase-t25-report.json"));
const BASE_REF = "1da05b4", MANIFEST_REF = "8ded71d^";
const { FLOW, LINE, FLOW_ID, LINE_ID, slugId } = T21;
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (x) => JSON.stringify(x);
const eq = (a, b) => J(a) === J(b);
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
const errOf = (r) => ({ status: r.status, body: typeof r.body === "string" ? r.body.slice(0, 300) : J(r.body).slice(0, 300) });
const itemNames = (b) => rows(b).map((x) => (typeof x === "string" ? x : x?.Name ?? x?.Value)).filter(Boolean);

// pacing for every request of this process (writes included): ≥ GAP_MS apart; a 429 is held and re-sent
const pacing = { requests: 0, writes: 0, held429: 0 };
{
  const realFetch = globalThis.fetch;
  let nextStart = 0, chain = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    const method = String(init?.method || "GET").toUpperCase();
    if (!APPLY && method !== "GET" && !/\/myitems\//.test(String(url))) throw new Error(`dry run refuses ${method} ${String(url).replace(/\/\/[^/]+/, "//<host>")}`);
    for (let attempt = 0; ; attempt++) {
      const slot = chain.then(async () => { const w = nextStart - Date.now(); if (w > 0) await sleep(w); nextStart = Date.now() + GAP_MS; });
      chain = slot.catch(() => {});
      await slot;
      pacing.requests++;
      if (method !== "GET") pacing.writes++;
      const res = await realFetch(url, init);
      if (res.status !== 429 || attempt >= 6) return res;
      pacing.held429++;
      const hold = Math.min(300000, 60000 * (attempt + 1));
      console.error(`   ! 429: holding ${hold / 1000}s, then re-sending (attempt ${attempt + 1}/6)`);
      nextStart = Math.max(nextStart, Date.now() + hold);
    }
  };
}
const kf = (await import("./client.mjs")).client();
const APP = kf.app;
const Q = () => `?_application_id=${APP}`;
const idMapFile = join(STATE, "id-map.json"), manifestFile = join(STATE, "apply-state.json");
const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const writeJson = (f, v) => writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
const backup = (name, blob) => { const d = join(STATE, "backups"); mkdirSync(d, { recursive: true }); writeFileSync(join(d, `t25-backup-${name}-${Date.now()}.json`), J(blob)); };

/** Append-only merge of a dataform draft: new entities copied, arrays gain the new ids, the listed scalars set. */
function mergeAppend(live, next, allowScalar) {
  const out = structuredClone(live), problems = [];
  for (const [id, e] of Object.entries(next)) {
    if (id === "Root" || !e || typeof e !== "object" || Array.isArray(e) || !e.Kind) continue;
    if (!(id in out)) { out[id] = structuredClone(e); continue; }
    const l = out[id];
    for (const [k, v] of Object.entries(e)) {
      if (k.startsWith("_") || eq(l[k], v)) continue;
      if (Array.isArray(v)) { const seen = new Set((l[k] || []).map((x) => J(x))); l[k] = [...(l[k] || []), ...v.filter((x) => !seen.has(J(x)))]; }
      else if (allowScalar.has(`${id}.${k}`)) l[k] = v;
      else problems.push(`${id}.${k}: live ${J(l[k])} vs new ${J(v)}`);
    }
  }
  return { merged: out, problems };
}

/** remap() swaps generated ids for server ids as text; role ids generated from bare words ("principal", "approver",
 *  "executive") also hit those words inside names and descriptions. Restore such text from the un-remapped build. */
function repairText(blob, raw, serverIds) {
  const fixed = [];
  for (const [id, e] of Object.entries(blob)) {
    if (!e || typeof e !== "object" || Array.isArray(e)) continue;
    for (const k of ["Name", "Description", "DisplayName", "HelpText"]) {
      const v = e[k];
      if (typeof v !== "string" || serverIds.includes(v) || !serverIds.some((sid) => v.includes(sid))) continue;
      const r = raw[id]?.[k];
      if (typeof r === "string") { e[k] = r; fixed.push(`${id}.${k}`); }
    }
  }
  return fixed;
}

async function openLegacy() {
  const open = [];
  for (let pg = 1; pg <= 10; pg++) {
    const r = await kf.call("POST", `/process/2/{acc}/${FLOW_ID}/myitems/inprogress?apply_preference=false&page_number=${pg}&page_size=200`, {});
    if (r.status !== 200) throw new Error(`inprogress list ${J(errOf(r))}`);
    const rs = rows(r.body);
    open.push(...rs);
    if (rs.length < 200) break;
  }
  // legacy = not a trade activity (no Stage_Code)
  return open.filter((it) => !it.Stage_Code);
}

async function main() {
  const report = { mode: APPLY ? "apply" : "dry-run", startedAt: new Date().toISOString(), app: APP, steps: {}, ok: false };
  try {
    if (APP !== T21.APP_ID) throw new Error(`.env KF_APP_ID is ${APP}; this runner only targets ${T21.APP_ID}`);
    // 0. offline plan
    const next = readJson(IR_PATH);
    const git = (ref) => JSON.parse(execFileSync("git", ["show", `${ref}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
    const idMap = readJson(idMapFile);
    // the base proof compares against the manifest as committed before T2.5 (a resumed run has already rewritten it)
    const manifest0 = JSON.parse(execFileSync("git", ["show", "HEAD:runs/promotion-governance/apply-state/apply-state.json"], { cwd: ROOT }).toString());
    const plan = offlinePlan({ base: git(BASE_REF), next, idMap, manifest: manifest0, manifestIr: git(MANIFEST_REF) });
    report.steps.offline = { problems: plan.problems, graph: plan.graphSummary };
    if (plan.problems.length) throw new Error(`offline plan: ${plan.problems.length} problem(s): ${plan.problems.slice(0, 5).join(" | ")}`);
    say(`offline plan OK: ${plan.graphSummary.steps} steps, ${plan.graphSummary.gotos} gotos, ${(plan.graphSummary.bytes / 1e6).toFixed(2)} MB`);
    const genToServer = plan.genToServer;

    // 1. retire gate
    const open = await openLegacy();
    report.steps.openLegacy = open.map((i) => `${i._id} ${i.Promotion_Reference ?? ""} ${i.Promotion_Title ?? ""}`);
    say(`open legacy items: ${open.length}`);
    if (open.length && !args.includes("--allow-open")) throw new Error(`${open.length} legacy item(s) still in progress: run the app's retire step first (npm run kf:rebase -- retire --apply)`);

    // 2. lists
    report.steps.lists = [];
    const listOps = [...T21.NEW_LISTS.map(([n, items]) => ({ list: n, items, op: "create" })), ...Object.keys(T21.LIST_APPENDS).map((n) => ({ list: n, items: next.lists.find((l) => l.name === n).items, op: "append" }))];
    for (const op of listOps) {
      const gen = slugId(op.list);
      let listId = genToServer[gen] || gen;
      const row = { list: op.list, op: op.op, id: listId };
      report.steps.lists.push(row);
      const probe = await kf.call("GET", `/flow/2/{acc}/list/${listId}${Q()}`);
      const mine = probe.status === 200 && probe.body?._application_id === APP;
      if (probe.status === 200 && !mine) throw new Error(`list id ${listId} is owned by ${probe.body?._application_id}`);
      if (!mine && op.op !== "create") throw new Error(`list ${op.list} (${listId}) is not live (GET ${probe.status})`);
      if (!mine) {
        if (!APPLY) { row.action = `would create, then write ${op.items.length} items`; say(`list ${op.list}: ${row.action}`); continue; }
        const cr = await kf.call("POST", `/flow/2/{acc}/list/${Q()}`, { Name: op.list, Description: "" }, { retries: 0 });
        let id = cr.body?._id;
        if (!id) { const chk = await kf.call("GET", `/flow/2/{acc}/list/${listId}${Q()}`); if (chk.status === 200 && chk.body?._application_id === APP) id = listId; }
        if (!id) throw new Error(`list ${op.list} create failed: ${J(errOf(cr))}`);
        row.created = cr.status; row.id = listId = id;
        genToServer[gen] = id;
        const m = readJson(idMapFile); m.genToServer[gen] = id; writeJson(idMapFile, m);
      }
      const live = itemNames((await kf.call("GET", `/flow/2/{acc}/list/${listId}/items${Q()}`)).body);
      const outside = live.filter((x) => !op.items.includes(x));
      if (outside.length) throw new Error(`list ${op.list}: live items outside the new set (${outside.join(", ")})`);
      if (eq([...live].sort(), [...op.items].sort())) row.action = "already";
      else if (APPLY) {
        const put = await kf.call("POST", `/flow/2/{acc}/list/${listId}/items`, { ListItems: op.items }, { retries: 0 });
        const back = itemNames((await kf.call("GET", `/flow/2/{acc}/list/${listId}/items${Q()}`)).body);
        row.action = "written"; row.post = put.status; row.readBack = back.length;
        if (!eq([...back].sort(), [...op.items].sort())) throw new Error(`list ${op.list}: items did not read back (${back.length}/${op.items.length})`);
      } else row.action = `would write ${op.items.length} items (live ${live.length})`;
      say(`list ${op.list} (${listId}): ${row.action}`);
    }

    // 3. PG Activity Line (append-only)
    {
      const lineNew = plan.nextOf(LINE_ID);
      const draftPath = `/metadata/2/{acc}/form/${LINE_ID}/draft`;
      const d = await kf.call("GET", draftPath);
      if (d.status !== 200 || !d.body?.Root) throw new Error(`${LINE_ID}: draft unreadable ${J(errOf(d))}`);
      const allow = new Set([`${LINE_ID}.Name`, ...Object.keys(T21.FIELD_CHANGES[LINE]).map((f) => `${f}.Name`)]);
      const { merged, problems } = mergeAppend(d.body, lineNew, allow);
      const newFields = Object.values(lineNew).filter((e) => e?.Kind === "Field" && !(e.Id in d.body)).map((e) => e.Id);
      report.steps.line = { newFields: newFields.length, problems, already: eq(merged, d.body) };
      if (problems.length) throw new Error(`${LINE_ID}: not append-only: ${problems.slice(0, 3).join(" | ")}`);
      say(`line form: +${newFields.length} fields; ${report.steps.line.already ? "already merged" : APPLY ? "PUT + publish" : "would PUT + publish"}`);
      if (APPLY && !report.steps.line.already) {
        backup(LINE_ID, d.body);
        const put = await kf.call("PUT", draftPath, merged, { retries: 0 });
        if (put.status >= 300) throw new Error(`${LINE_ID}: draft PUT ${J(errOf(put))}`);
        const pub = await kf.call("POST", `/metadata/2/{acc}/form/${LINE_ID}/publish`, {}, { retries: 0 });
        if (pub.status >= 300) throw new Error(`${LINE_ID}: publish ${J(errOf(pub))}`);
        const back = (await kf.call("GET", draftPath)).body || {};
        const missing = newFields.filter((f) => !(f in back));
        report.steps.line.readBack = { missing };
        if (missing.length) throw new Error(`${LINE_ID}: read-back missing ${missing.join(", ")}`);
        const m = readJson(manifestFile); m[LINE_ID] = blobHash(lineNew); writeJson(manifestFile, m);
        say(`line form published; ${newFields.length} new fields read back`);
      }
    }

    // 4. PG Trade Activity (replace the graph, keep every field)
    {
      const draftPath = `/metadata/2/{acc}/process/${FLOW_ID}/draft`;
      const d = await kf.call("GET", draftPath);
      if (d.status !== 200 || !d.body?.Root) throw new Error(`${FLOW_ID}: draft unreadable ${J(errOf(d))}`);
      const nextBlob = plan.nextOf(FLOW_ID);
      const wordIds = Object.entries(genToServer).filter(([k, v]) => k && v && k !== v && /^[a-z][a-z_ ]*$/i.test(k) && !/_A\d\d$/.test(k)).map(([, v]) => v);
      const raw = plan.built.artifacts.find((a) => a.id === FLOW_ID)?.blob ?? {};
      const repaired = repairText(nextBlob, raw, wordIds);
      say(`text repaired after remap: ${repaired.length ? repaired.join(", ") : "none"}`);
      const p = planReplace(d.body, nextBlob, { allowedFieldChanges: plan.allowed });
      report.steps.process = { removed: p.removed, added: p.added, removedActivities: p.removedActivities, foreign: p.foreign.length, changedFields: p.changedFields, bytes: p.bytes, problems: p.problems };
      if (p.problems.length) throw new Error(`${FLOW_ID}: replace plan: ${p.problems.slice(0, 5).join(" | ")}`);
      say(`process plan: remove ${J(p.removed)}; add ${J(p.added)}; merged ${(p.bytes / 1e6).toFixed(2)} MB`);
      if (APPLY) {
        backup(FLOW_ID, d.body);
        const put = await kf.call("PUT", draftPath, p.merged, { retries: 0 });
        report.steps.process.put = put.status;
        if (put.status >= 300) throw new Error(`${FLOW_ID}: draft PUT ${J(errOf(put))}`);
        say(`process draft PUT ${put.status}`);
        const fx = await fixStepPerms(FLOW_ID, { publish: true, backupDir: join(STATE, "backups") });
        report.steps.process.fixStepPerms = fx;
        if (fx?.error) throw new Error(`${FLOW_ID}: fixStepPerms ${J(fx)}`);
        if (fx?.publish === undefined || fx.publish === null) {
          const pub = await kf.call("POST", `/metadata/2/{acc}/process/${FLOW_ID}/publish`, {}, { retries: 0 });
          report.steps.process.publish = pub.status;
          if (pub.status >= 300) throw new Error(`${FLOW_ID}: publish ${J(errOf(pub))}`);
          say(`process publish ${pub.status}`);
        } else report.steps.process.publish = fx.publish;
        say(`fixStepPerms: ${J(fx).slice(0, 300)}`);
        const back = (await kf.call("GET", draftPath)).body || {};
        const names = new Set(Object.values(back).filter((e) => e?.Kind === "Activity").map((e) => e.Name));
        const wantSteps = T21.flatSteps(next.forms.find((f) => f.name === FLOW).workflow.steps).map((s) => s.name).filter(Boolean);
        const missing = wantSteps.filter((n) => !names.has(n));
        const perms = await stepPermsStatus(FLOW_ID);
        const shell = await kf.call("GET", `/flow/2/{acc}/process/${FLOW_ID}${Q()}`);
        report.steps.process.readBack = { activities: names.size, missingSteps: missing, perms, shellName: shell.body?.Name, status: shell.body?.Status };
        if (missing.length) throw new Error(`${FLOW_ID}: steps missing after publish: ${missing.join(", ")}`);
        if (back.PublishedAt && Date.parse(back.PublishedAt) < Date.parse(report.startedAt)) throw new Error(`${FLOW_ID}: PublishedAt ${back.PublishedAt} predates this run (not published)`);
        const m = readJson(manifestFile); m[FLOW_ID] = blobHash(nextBlob); writeJson(manifestFile, m);
        say(`process published: ${names.size} activities; shell "${shell.body?.Name}" ${shell.body?.Status}; perms ${J(perms).slice(0, 200)}`);
      }
    }

    // 5. grants
    report.steps.grants = [];
    const rl = await kf.call("GET", `/app_role/2/{acc}/list${Q()}&page_size=200&page_number=1`);
    const roleIds = Object.fromEntries(rows(rl.body).map((r) => [r.Name, r._id]));
    for (const g of T21.GRANT_CHANGES) {
      const form = next.forms.find((f) => f.name === g.model);
      const fid = form.name === FLOW ? FLOW_ID : LINE_ID;
      const gr = flowGrant(form.flowType, { editable: g.level !== "ReadOnly", admin: false });
      const roleId = roleIds[g.role];
      if (!roleId) throw new Error(`role ${g.role} not live`);
      const mem = await kf.call("GET", `/flow/2/{acc}/${gr.family}/${fid}/member${Q()}&page_size=200&page_number=1`);
      const have = rows(mem.body).find((x) => x._id === roleId);
      const row = { role: g.role, flow: fid, want: `${gr.role} ${J(gr.permission)}`, have: have ? `${have.Role} ${J(have.Permission)}` : "none" };
      report.steps.grants.push(row);
      if (have && have.Role === gr.role && eq([...(have.Permission || [])].sort(), [...gr.permission].sort())) { row.action = "already"; continue; }
      if (!APPLY) { row.action = "would grant"; continue; }
      const r = await kf.call("POST", `/flow/2/{acc}/${gr.family}/${fid}/member/batch${Q()}`, [{ _id: roleId, Name: g.role, _application_id: APP, Role: gr.role, Permission: gr.permission, Kind: "AppRole" }], { retries: 0 });
      row.action = `granted ${r.status}`;
      if (r.status >= 300) throw new Error(`grant ${g.role} on ${fid}: ${J(errOf(r))}`);
    }
    say(`grants: ${report.steps.grants.map((g) => `${g.role}@${g.flow}: ${g.action}`).join("; ")}`);
    report.ok = true;
    say(`${APPLY ? "APPLY" : "DRY RUN"} OK — ${pacing.requests} request(s), ${pacing.writes} write(s), ${pacing.held429} held 429(s)`);
  } catch (e) {
    report.error = String(e.message || e);
    console.error(`FAILED: ${report.error}`);
  } finally {
    report.pacing = pacing;
    report.finishedAt = new Date().toISOString();
    writeFileSync(REPORT, JSON.stringify(report, null, 1) + "\n");
  }
  return report.ok ? 0 : 1;
}
process.exit(await main());
