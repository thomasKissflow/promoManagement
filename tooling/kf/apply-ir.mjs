// Apply an App-Spec IR INTO the existing app in .env (KF_APP_ID) with the Kissflow App Agents engine.
// Wraps engine/client.mjs applyIR with the fixes proven on this tenant during the CAFM build:
//   · reuse:{appId}      never creates an app (the engine CLI `apply` always does; master §1.3)
//   · page_size=200      on every GET list/member/report sent through call() (engine reads page 1 = 10 rows,
//                        so an 11th role is missed and DUPLICATED on re-apply — kf-engine-gaps)
//   · pageMode "none"    no native pages, no AI pages (custom-UI build)
//   · app-level guard    blocks page create, app draft PUT and app publish. applyIR still tries to make a
//                        "<Board> Board" Kanban page for every Case and then REWRITES the app nav and
//                        publishes the app; the guard turns those into a logged no-op (status 599)
//   · stateDir           apply-state.json + id-map.json checkpoint; later runs reuse the gen→server map
//   · fixStepPerms       adds the Column::Permission back-refs the engine omits, so per-step field
//                        permissions take effect (CAFM fix-step-perms), then re-publishes
//   · comparison fix     every draft PUT re-homes infix > < >= <= != nodes from Category "Boolean" to the
//                        operand category; as emitted, "Amount > 50000" fails every submit with 01088
//                        "Function is not implemented" (Phase 3 probe Q6; see patch-comparisons.mjs); the same
//                        PUT also re-homes NOT / ISBLANK / HAS function nodes (workflow-ext fixFunctionCategories,
//                        rebase probes P3b/P6: as emitted they fail every submit into the step with 01088)
//   · ext                (optional { <model id>: workflow-ext spec }) every draft PUT of that process first gets
//                        applyExt (Field assignees, gotos, SLAs, buttons, send-back targets), so one PUT carries the
//                        whole graph (rebase T2.1: the PG Trade Activity graph is authored engine + workflow-ext)
//   · skipListItems      (optional Set of server list ids) PASS 1b does not re-POST items the caller already
//                        wrote and read back (tooling/kf/apply-v1.mjs lists step); answered 208, not a write
// Secrets: reads .env into process.env for the engine; prints nothing secret.
//
// usage (library):  import { applyInto, fixStepPerms, stepPermsStatus } from "./apply-ir.mjs";
//                   const rep = await applyInto(ir, { stateDir, allowRolePut: true });
//                   await fixStepPerms(processId, { publish: false, fixComparisons: true });
//                   const s = await stepPermsStatus(processId);   // {permissions, backrefs, booleanComparisons, conditions}
// usage (CLI):      node tooling/kf/apply-ir.mjs <ir.json> --state <dir> [--check] [--fix-step-perms] [--no-role-put]
//   --check          validate only (engine validateIR), no writes
//   --no-role-put    block applyIR's automatic "add the app creator to every role" (PUT /app_role/…)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./client.mjs";
import { fixComparisonCategory } from "./patch-comparisons.mjs";
import { fixFunctionCategories, applyExt } from "./workflow-ext.mjs";

/** Both runtime fixes on a draft blob (comparison operands, function categories). Returns the nodes changed. */
export function fixDraftNodes(blob) {
  return { comparisons: fixComparisonCategory(blob), functions: fixFunctionCategories(blob) };
}
/** The whole draft transform of the apply path: the workflow extensions the engine cannot author (workflow-ext
 *  applyExt: Field assignees, gotos, step SLAs, buttons, send-back targets) for a process whose model id (the
 *  blob's Root, generated or server id) has an entry in `ext`, then both runtime fixes. Idempotent, so the PUT of
 *  PASS 2 and a later fixStepPerms PUT can both run it. Returns { ext: log | null, comparisons, functions }. */
export function draftTransform(blob, ext = null) {
  // `ext` may also be a function (blob) => spec | null (rebase T4.1/T5.1: a NEW flow's server id is known only after
  // PASS 1, so the caller picks the spec by the model's Name; the function may repair the blob's text first)
  const spec = ext && blob?.Root ? (typeof ext === "function" ? ext(blob) : ext[blob.Root]) : null;
  const log = spec ? applyExt(blob, spec) : null;
  return { ext: log, ...fixDraftNodes(blob) };
}
const fixedNote = (id, n) => [n.comparisons && `${n.comparisons} comparison node(s)`, n.functions && `${n.functions} function node(s)`].filter(Boolean).map((x) => `${id}: ${x}`);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENGINE = join(ROOT, "engine");

// the engine's clientFromEnv reads process.env; never print these
const env = loadEnv();
for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;
process.env.KF_AI_PAGES = "0";

const { applyIR, clientFromEnv } = await import(join(ENGINE, "client.mjs"));
const { normalizeIR } = await import(join(ENGINE, "builders.mjs"));
const { validateIR } = await import(join(ENGINE, "ir.mjs"));

export const APP = env.KF_APP_ID;

/** Engine client with the page_size fix and the app-level write guard. */
export function guardedClient({ allowRolePut = true, blocked = [], fixComparisons = true, patched = [], skipListItems = null, ext = null } = {}) {
  const base = clientFromEnv();
  const acc = base.acc;
  const isAppLevelWrite = (method, path) =>
    (method === "POST" && new RegExp(`^/flow/2/${acc}/application/${APP}/page/?(\\?|$)`).test(path)) ||
    (method !== "GET" && new RegExp(`^/metadata/2/${acc}/application/${APP}/(draft|publish)`).test(path)) ||
    (method !== "GET" && new RegExp(`^/metadata/2/${acc}/application/${APP}/page/`).test(path)) ||
    (!allowRolePut && method === "PUT" && new RegExp(`^/app_role/2/${acc}/`).test(path));
  const call = (method, path, ...rest) => {
    if (isAppLevelWrite(method, path)) {
      blocked.push(`${method} ${path.replace(acc, "{acc}")}`);
      return Promise.resolve({ status: 599, body: { blockedBy: "apply-ir guard (app-level write)" } });
    }
    if (fixComparisons && method === "PUT" && new RegExp(`^/metadata/2/${acc}/(form|process|case)/[^/]+/draft$`).test(path) && rest[0]) {
      const t = draftTransform(rest[0], ext);
      if (t.ext) patched.push(`${path.split("/")[5]}: workflow-ext applied`);
      patched.push(...fixedNote(path.split("/")[5], t));
    }
    if (method === "GET" && /\/(list|explore|member|report)(\?|$|\/?\?)/.test(path) && !/page_size=/.test(path))
      path += (path.includes("?") ? "&" : "?") + "page_size=200&page_number=1";
    return base.call(method, path, ...rest);
  };
  // base.putDraft/publish/createFlow close over the engine's INNER call, so the draft PUT of PASS 2 must be
  // intercepted here, not in call()
  const putDraft = (type, id, blob) => {
    if (fixComparisons && blob) {
      const t = draftTransform(blob, ext);
      if (t.ext) patched.push(`${id}: workflow-ext applied`);
      patched.push(...fixedNote(id, t));
    }
    return base.putDraft(type, id, blob);
  };
  // PASS 1b calls base.putListItems (its own inner call), so a caller-written list is skipped here
  const putListItems = (id, items) => {
    if (skipListItems?.has(id)) { blocked.push(`list items ${id} (already written + read back by caller)`); return Promise.resolve({ status: 208, body: { skippedBy: "apply-ir skipListItems" } }); }
    return base.putListItems(id, items);
  };
  return { ...base, call, putDraft, putListItems };
}

/** Validate + apply `ir` into APP. Returns the engine report plus `blocked` (guarded calls). */
export async function applyInto(ir, { stateDir, allowRolePut = true, checkOnly = false, ignore = ["NO_WORKFLOW"], skipListItems = null, ext = null } = {}) {
  if (!stateDir) throw new Error("stateDir is required (holds apply-state.json + id-map.json)");
  if (ir.app?.id && ir.app.id !== APP) throw new Error(`IR app id ${ir.app.id} is not the .env app ${APP}`);
  ir = normalizeIR({ ...ir, app: { ...(ir.app || {}), id: APP } });
  const v = validateIR(ir);
  const errs = v.issues.filter((i) => i.level === "error" && !ignore.includes(i.code));
  const warns = v.issues.filter((i) => i.level === "warning");
  if (errs.length) return { ok: false, validation: { errors: errs, warnings: warns } };
  if (checkOnly) return { ok: true, validation: { errors: [], warnings: warns } };
  mkdirSync(stateDir, { recursive: true });
  const idMapFile = join(stateDir, "id-map.json");
  const prior = existsSync(idMapFile) ? JSON.parse(readFileSync(idMapFile, "utf8")) : { app: APP, genToServer: {} };
  if (prior.app && prior.app !== APP) throw new Error(`id-map points at ${prior.app}, expected ${APP}`);
  const blocked = [], patched = [];
  const client = guardedClient({ allowRolePut, blocked, patched, skipListItems, ext });
  const rep = await applyIR(ir, { client, stateFile: join(stateDir, "apply-state.json"), aiPages: false, pageMode: "none", reuse: { appId: APP, genToServer: prior.genToServer || {} }, prodFirst: false });
  rep.blocked = blocked;
  rep.comparisonsPatched = patched;
  rep.validationWarnings = warns.map((w) => `${w.code}: ${w.msg}`);
  return { ok: !rep.errors?.length, report: rep };
}

/** Add missing Column::Permission back-refs on a process draft (and, with fixComparisons, re-home Boolean
 *  comparison nodes in the same draft), PUT once, optionally publish. Idempotent. */
export async function fixStepPerms(processId, { publish = true, backupDir, fixComparisons = false } = {}) {
  const c = clientFromEnv();
  const d = (await c.call("GET", `/metadata/2/${c.acc}/process/${processId}/draft`)).body;
  if (!d || !d.Root) return { processId, error: "draft unreadable" };
  if (backupDir) { mkdirSync(backupDir, { recursive: true }); writeFileSync(join(backupDir, `backup-${processId}-${Date.now()}.json`), JSON.stringify(d)); }
  const perms = Object.values(d).filter((o) => o && o.Kind === "Permission" && o.Activity && o.Column);
  let added = 0;
  for (const p of perms) {
    const col = d[p.Column];
    if (!col) continue;
    const refs = (col["Column::Permission"] ||= []);
    if (!refs.includes(p.Id)) { refs.push(p.Id); added++; }
  }
  const fixed = fixComparisons ? fixDraftNodes(d) : { comparisons: 0, functions: 0 };
  const cmpFixed = fixed.comparisons, fnFixed = fixed.functions;
  if (!added && !cmpFixed && !fnFixed) return { processId, permissions: perms.length, added: 0, cmpFixed: 0, fnFixed: 0, put: "skipped (already linked)" };
  const put = await c.call("PUT", `/metadata/2/${c.acc}/process/${processId}/draft`, d);
  const pub = publish && put.status < 300 ? await c.call("POST", `/metadata/2/${c.acc}/process/${processId}/publish`, {}) : { status: null };
  return { processId, permissions: perms.length, added, cmpFixed, fnFixed, put: put.status, publish: pub.status, ...(put.status >= 300 ? { error: JSON.stringify(put.body).slice(0, 200) } : {}) };
}

/** READ-ONLY: step-permission and condition health of a process draft (C3 read-back). */
export async function stepPermsStatus(processId) {
  const c = clientFromEnv();
  const r = await c.call("GET", `/metadata/2/${c.acc}/process/${processId}/draft`);
  const d = r.body;
  if (r.status >= 300 || !d?.Root) return { processId, status: r.status, error: "draft unreadable" };
  const perms = Object.values(d).filter((o) => o && o.Kind === "Permission" && o.Activity && o.Column);
  const backrefs = perms.filter((p) => (d[p.Column]?.["Column::Permission"] || []).includes(p.Id)).length;
  const booleanComparisons = Object.values(d).filter((n) => n && n.Kind === "Node" && n.Syntax === "Infix" && /^(>|<|>=|<=|!=)$/.test(n.Value) && n.Category === "Boolean").length;
  const unfixedFunctions = fixFunctionCategories(structuredClone(d)); // read-only: count what the fix would change
  const conditions = Object.values(d).filter((a) => a && a.Kind === "Activity" && a["Activity::Expression"]?.length).map((a) => `${a.Name}: ${d[a["Activity::Expression"][0]]?.ExpressionStr ?? "?"}`);
  const mandatory = perms.filter((p) => p.Permission === "Mandatory").length;
  return { processId, status: r.status, permissions: perms.length, backrefs, booleanComparisons, unfixedFunctions, conditions, mandatory };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const irPath = args.find((a) => !a.startsWith("--"));
  const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (!irPath || !flag("--state")) { console.error("usage: node tooling/kf/apply-ir.mjs <ir.json> --state <dir> [--check] [--fix-step-perms] [--no-role-put]"); process.exit(2); }
  const ir = JSON.parse(readFileSync(resolve(irPath), "utf8"));
  const out = await applyInto(ir, { stateDir: resolve(flag("--state")), checkOnly: args.includes("--check"), allowRolePut: !args.includes("--no-role-put") });
  console.log(JSON.stringify(out.validation ?? { errors: out.report?.errors, blocked: out.report?.blocked }, null, 1));
  if (out.report && args.includes("--fix-step-perms"))
    for (const f of (ir.forms || []).filter((f) => f.flowType === "Process")) {
      const id = out.report.created?.find((x) => x.gen === `${f.name.replace(/[^A-Za-z0-9]+/g, "_")}_A00`)?.server ?? `${f.name.replace(/[^A-Za-z0-9]+/g, "_")}_A00`;
      console.log(JSON.stringify(await fixStepPerms(id)));
    }
  process.exit(out.ok ? 0 : 1);
}
