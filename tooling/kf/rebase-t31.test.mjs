// Offline checks for rebase T3.1 (no Kissflow calls): the Phase 3 IR is in app-spec.json and idempotent; the deduction
// graph equals the app's stage map DED rows and passes its checks (which are not vacuous); PG Trade Activity is unchanged
// against the T2.5 IR and every Phase 3 write is already permitted (T3.1-01/02); the merges the T3.5 runner uses are
// append-only; the runner's offline plan passes; PHASE3-FLOWS.md is the current rendering of the IR.
// usage: node --test tooling/kf/rebase-t31.test.mjs   (PG_APP_DIR=<main checkout>/app to point elsewhere)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";
import * as T31 from "./rebase-t31-ir.mjs";
import { applyExt } from "./workflow-ext.mjs";
import { mergeAppend, allowedChanges, irGates, repairText } from "./apply-rebase-t35.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const APP = resolve(process.env.PG_APP_DIR || join(ROOT, "..", "Promotion Management", "app"));
const spec = () => JSON.parse(readFileSync(T31.SPEC, "utf8"));
const t25 = () => JSON.parse(execFileSync("git", ["show", `${T31.T25_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
const vals = (b) => Object.values(b).filter((x) => x && typeof x === "object");
const actOf = (b, name) => vals(b).find((a) => a.Kind === "Activity" && a.Name === name);
const built = () => { const ir = spec(); return { ir, claim: ir.forms.find((f) => f.name === T31.CLAIM), taForm: ir.forms.find((f) => f.name === T21.FLOW), ...T31.buildAll(ir) }; };

test("app-spec.json carries the whole T3.1 patch (re-running it changes nothing); display names set, ids and IR names kept, new fields optional", () => {
  const ir = spec();
  assert.deepEqual(T31.patchSpec(ir), []);
  assert.deepEqual(T21.patchSpec(t31Applied()), [], "the T2.1 patch still holds (on the applied T3.1 IR: T4.1/T5.1 add the revise gate)");
  const f = (n) => ir.forms.find((x) => x.name === n);
  assert.equal(f(T31.CLAIM).displayName, "PG Deduction");
  assert.equal(f(T31.SETTLEMENT).displayName, "PG Posting Set");
  for (const n of [T31.CLAIM, T31.SETTLEMENT, T31.POSTING_LINE]) assert.equal(f(n).id, undefined, `${n} keeps the id derived from its IR name`);
  for (const adds of Object.values(T31.FIELD_ADDS)) for (const a of adds) assert.ok(!a.required, `${a.id} is optional`);
  assert.equal(f(T31.CLAIM).fields.find((x) => x.id === "Promotion").required, undefined);
  assert.equal(f(T31.CLAIM).fields.find((x) => x.id === "Retail_Partner").required, undefined);
  assert.equal(f(T31.SETTLEMENT).fields.find((x) => x.id === "Claim").required, undefined);
  assert.equal(f(T31.SETTLEMENT).fields.find((x) => x.id === "Settlement_Route").required, true, "kept: Phase 3 rounds write Posting approval");
  for (const n of [T31.CLAIM, T31.SETTLEMENT, T31.POSTING_LINE]) assert.ok(f(n).description.length <= 250, `${n} description ≤ 250`);
  // every Select / Multiselect bound to a defined list; every reference to a defined flow
  const lists = new Set(ir.lists.map((l) => l.name)), flows = new Set(ir.forms.map((x) => x.name));
  for (const n of [...Object.keys(T31.FIELD_ADDS), T31.POSTING_LINE]) for (const x of f(n).fields) {
    if (/Select/.test(x.type)) assert.ok(lists.has(x.referredList), `${n}.${x.id} → ${x.referredList}`);
    if (x.type === "Reference") assert.ok(flows.has(x.ref) && x.lookup?.length, `${n}.${x.id} → ${x.ref}`);
  }
  for (const [n] of T31.NEW_LISTS) assert.match(n, /^PG /);
  assert.deepEqual(ir.lists.find((l) => l.name === "PG Intake Channel").items.slice(-2), ["Statement", "Portal claim"]);
});

// the T3.1 IR as applied by T3.5 (1aa91aa): since rebase T4.1/T5.1 the working app-spec.json also adds the Phase 4 and 5
// flows, lists and grants, which the T3.1 gates refuse by design
const t31Applied = () => JSON.parse(execFileSync("git", ["show", "1aa91aa:runs/promotion-governance/app-spec.json"], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
test("IR gates: only the T3.1 flows change, lists append-only, grants exactly D66, never above Editable", () => {
  const base = t25(), next = t31Applied();
  assert.deepEqual(irGates(base, next), []);
  const adds = next.permissions.filter((p) => !base.permissions.some((b) => b.role === p.role && b.model === p.model));
  assert.equal(adds.length, T31.GRANT_ADDS.length);
  assert.ok(next.permissions.every((p) => ["Editable", "ReadOnly"].includes(p.level)));
  assert.deepEqual(next.permissions.filter((p) => p.model === T31.POSTING_LINE).map((p) => `${p.role}:${p.level}`).sort(),
    ["Claims Analyst:Editable", "Commercial Finance:Editable", "Executive:ReadOnly", "Principal:ReadOnly", "Retail Partner:ReadOnly", "Trade Marketing:ReadOnly"]);
  // not vacuous
  const bad = structuredClone(next); bad.forms.find((x) => x.name === "PG Evidence").fields.pop();
  assert.ok(irGates(base, bad).some((p) => /PG Evidence: changed/.test(p)));
  const bad2 = structuredClone(next); bad2.permissions.push({ role: "Field Merchandiser", model: T31.POSTING_LINE, level: "ReadOnly", scope: "my" });
  assert.ok(irGates(base, bad2).some((p) => /grant count/.test(p)));
});

test("deduction steps ↔ stage codes: every code and native name equals the app's PG Stage Map DED rows (DED.CLASSIFY is not a step)", { skip: !existsSync(join(APP, "src/seed/stageMap.ts")) && `app checkout not found at ${APP}` }, () => {
  const src = readFileSync(join(APP, "src/seed/stageMap.ts"), "utf8");
  const appRows = Object.fromEntries([...src.matchAll(/\["(DED\.[A-Z_]+)",\s*"[^"]*",\s*"[a-z_]+",\s*("([^"]*)"|null)/g)].map((m) => [m[1], m[3] ?? null]));
  assert.equal(appRows["DED.CLASSIFY"], null);
  delete appRows["DED.CLASSIFY"];
  assert.deepEqual(T31.EXPECTED_DED, appRows);
  assert.deepEqual(Object.fromEntries(spec().forms.find((f) => f.name === T31.CLAIM).workflow.steps.map((s) => [s.stage_code, s.name])), appRows);
});

test("the built deduction graph passes every check; design rules: Claimers with NOT(ISBLANK()), Reject and Withdraw hidden, Phase 4 steps isolated, no legacy step left", () => {
  const { claim, ded } = built();
  const b = ded.blob;
  assert.deepEqual(T31.checkDeductionGraph(b, claim), []);
  const uc = actOf(b, "Sales unit review and claim");
  assert.deepEqual(uc["Activity::Resource"].map((r) => b[r].Field), ["Claimers"]);
  assert.match(b[uc["Activity::Expression"][0]].ExpressionStr, /NOT\(ISBLANK\(Claimers\)\)/);
  for (const n of ["Validation", "Write-off Approval", "Settlement", "Closed"]) assert.equal(actOf(b, n), undefined, `legacy step ${n} gone`);
  const reject = vals(b).find((c) => c.Kind === "Column" && c.Type === "Button" && c.Name === "Reject");
  const tasks = vals(b).filter((a) => a.Kind === "Activity" && a.NodeType === "UserTask");
  assert.equal(tasks.length, 4);
  assert.ok(tasks.every((a) => reject["Column::Permission"].some((p) => b[p].Activity === a.Id && b[p].Permission === "Hidden")));
  assert.ok(vals(b).filter((n) => n.Kind === "Node" && n.Value === "ISBLANK").every((n) => n.Category === "UserList" && n.DataType === "Boolean"));
  assert.ok(vals(b).filter((n) => n.Kind === "Node" && n.Value === "HAS").every((n) => n.Category === "StringList"));
  assert.equal(b[T31.CLAIM_ID].Name, "PG Deduction");
  const again = structuredClone(b); applyExt(again, T31.extOfDeduction(claim));
  assert.deepEqual(again, b, "a second applyExt changes nothing");
});

test("checkDeductionGraph is not vacuous: missing NOT(ISBLANK()), a shown Reject, a degraded condition, a renamed step, a Phase 4 leak", () => {
  const { ir, claim, ded } = built();
  const mutate = (fn) => { const f = structuredClone(claim); fn(f); const x = structuredClone(ir); x.forms[x.forms.findIndex((y) => y.name === T31.CLAIM)] = f; return T31.checkDeductionGraph(T31.buildAll(x).ded.blob, f); };
  const S = (f, c) => f.workflow.steps.find((s) => s.stage_code === c);
  assert.ok(mutate((f) => { S(f, "DED.UNIT_CLAIM").condition = `AND(${T31.REMAINDER}, Claim_Route = "Sales unit")`; }).some((p) => /without NOT\(ISBLANK\(Claimers\)\)/.test(p)));
  assert.ok(mutate((f) => { S(f, "DED.UNIT_CLAIM").condition = `AND(${T31.REMAINDER}, NOT(ISBLANK(Claimers)))`; }).some((p) => /Phase 4 only/.test(p)));
  assert.ok(mutate((f) => { S(f, "DED.CLOSE").condition = "Unmatched_Amount > > 0"; }).some((p) => /DED\.CLOSE: condition not compiled/.test(p)));
  assert.ok(mutate((f) => { S(f, "DED.MATCH").name = "Match"; }).some((p) => /not the stage map's DED rows/.test(p)));
  assert.ok(mutate((f) => { S(f, "DED.WRITEOFF").field_permissions.Statement = "Editable"; }).some((p) => /DED\.WRITEOFF/.test(p)));
  const b = structuredClone(ded.blob);
  const rejectCol = vals(b).find((c) => c.Kind === "Column" && c.Type === "Button" && c.Name === "Reject");
  const m = actOf(b, "Matching");
  b[rejectCol["Column::Permission"].find((p) => b[p].Activity === m.Id)].Permission = "Editable";
  assert.ok(T31.checkDeductionGraph(b, claim).some((p) => /DED\.MATCH: Reject must be Hidden/.test(p)));
});

test("PG Trade Activity: unchanged against the T2.5 IR (T3.1-01) and every Phase 3 write already permitted (T3.1-02); both checks catch a change", () => {
  const base = t25(), { ir, ta, taForm: form } = built();
  assert.deepEqual(T31.taAdditiveCheck(base, t31Applied()), [], "as applied by T3.5 (the T4.1/T5.1 revise gate is checked in rebase-t45.test.mjs)");
  assert.deepEqual(T31.auditTaPermissions(ta.blob, form), []);
  assert.deepEqual(Object.keys(T31.TA_PERMISSION_ADDITIONS), []);
  assert.equal(T21.flatSteps(form.workflow.steps).length, 40);
  // not vacuous
  const x = structuredClone(ir);
  const exec = T21.flatSteps(x.forms.find((f) => f.name === T21.FLOW).workflow.steps).find((s) => s.stage_code === "ACT.EXEC");
  exec.field_permissions[T21.nameOf("Proof_Due_Date")] = "ReadOnly";
  assert.ok(T31.taAdditiveCheck(base, x).some((p) => /ACT\.EXEC: permission Proof Due Date Editable → ReadOnly/.test(p)));
  const fx = x.forms.find((f) => f.name === T21.FLOW);
  assert.ok(T31.auditTaPermissions(T31.buildAll(x).ta.blob, fx).some((p) => /ACT\.EXEC: Proof_Due_Date is ReadOnly/.test(p)));
  const post = T21.flatSteps(fx.workflow.steps).find((s) => s.stage_code === "ACT.POST_APPR");
  post.field_permissions.Comments = "Editable";
  assert.ok(T31.auditTaPermissions(T31.buildAll(x).ta.blob, fx).some((p) => /ACT\.POST_APPR: must be read-only/.test(p)));
});

test("mergeAppend (T3.5 dataform path): appends, sets only the listed scalars, drops only the listed properties, idempotent", () => {
  const live = { Root: "M", M: { Id: "M", Kind: "Model", Name: "Old", "Model::Field": ["A"] }, A: { Id: "A", Kind: "Field", Name: "A", Required: true }, B: { Id: "B", Kind: "Field", Name: "B", Required: true }, _meta: 1 };
  const next = { Root: "M", M: { Id: "M", Kind: "Model", Name: "New", "Model::Field": ["A", "C"] }, A: { Id: "A", Kind: "Field", Name: "A" }, B: { Id: "B", Kind: "Field", Name: "B", Required: true }, C: { Id: "C", Kind: "Field", Name: "C" } };
  const ok = mergeAppend(live, next, { allowScalar: new Set(["M.Name"]), allowRemove: new Set(["A.Required"]) });
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.merged.M.Name, "New"); assert.equal(ok.merged.A.Required, undefined); assert.equal(ok.merged.B.Required, true);
  assert.deepEqual(ok.merged.M["Model::Field"], ["A", "C"]); assert.ok(ok.merged.C); assert.equal(ok.merged._meta, 1);
  assert.deepEqual(mergeAppend(ok.merged, next, { allowScalar: new Set(["M.Name"]), allowRemove: new Set(["A.Required"]) }).merged, ok.merged);
  const bad = mergeAppend(live, next, {});
  assert.ok(bad.problems.some((p) => /M\.Name/.test(p)) && bad.problems.some((p) => /A\.Required/.test(p)));
  assert.deepEqual([...allowedChanges(T31.SETTLEMENT).allowRemove], ["Claim.Required"]);
  assert.deepEqual([...allowedChanges(T31.CLAIM_LINE).allowScalar], []);
});

test("the T3.5 runner's offline plan passes (IR gates, base = apply-state, untouched flows, graphs, merges, replace plan, new flow); --apply with --offline is refused", () => {
  const out = execFileSync("node", [join(HERE, "apply-rebase-t35.mjs"), "--offline", "--next-ref", "1aa91aa"], { cwd: ROOT, encoding: "utf8" });
  assert.match(out, /IR gates: 0 problem\(s\); validateIR 0 error\(s\)/);
  assert.match(out, /other flows unchanged: yes; base = apply-state \(46b3bdc\): PG_Claim_A00 yes .*PG_Claim_Line_A00 yes, PG_Settlement_A00 yes, PG_Dispute_A00 yes/);
  assert.match(out, /PG Trade Activity: additive 0 problem\(s\), T3\.1-02 audit 0, T2\.1 graph checks 0; permission additions 0/);
  assert.match(out, /PG Deduction graph: 6 steps \(4 user tasks\).*checks: 0 problem\(s\)/);
  assert.match(out, /PG Claim replace plan .*\(Validation, Write-off Approval, Settlement, Closed\); kept ids Intake → Intake;.*0 problem\(s\)/);
  assert.match(out, /subset build = full build \(both repaired\): yes; the engine would create PG_Posting_Line_A00\.Description corrupted \(repaired on the live draft in step 4\)/);
  assert.match(out, /offline plan OK/);
  assert.throws(() => execFileSync("node", [join(HERE, "apply-rebase-t35.mjs"), "--offline", "--apply"], { cwd: ROOT, encoding: "utf8", stdio: "pipe" }), (e) => e.status === 2 && /cannot be combined with --apply/.test(String(e.stderr)));
});

test("PHASE3-FLOWS.md is the current rendering of the IR", () => {
  assert.equal(readFileSync(T31.DOC, "utf8"), T31.renderDoc(spec()) + "\n");
});

test("repairText on an engine-created draft (fix-1, safety-1): a bare-word role id remapped into a description is put back from the raw build, keyed by the server ids", () => {
  const draft = { SrvModel01: { Kind: "Model", Name: "PG Posting Line", Description: "One document of a round: customer credit note, RoFake000001 debit note or fund draw" }, Posting_Set: { Kind: "Field", Name: "Posting set" } };
  const raw = { PG_Posting_Line_A00: { Kind: "Model", Name: "PG Posting Line", Description: "One document of a round: customer credit note, principal debit note or fund draw" }, Posting_Set: { Kind: "Field", Name: "Posting set" } };
  const genToServer = { PG_Posting_Line_A00: "SrvModel01", principal: "RoFake000001" };
  const rawByServer = Object.fromEntries(Object.entries(raw).map(([k, v]) => [genToServer[k] || k, v]));
  assert.deepEqual(repairText(draft, rawByServer, ["RoFake000001"]), ["SrvModel01.Description"]);
  assert.match(draft.SrvModel01.Description, /principal debit note/);
  assert.deepEqual(repairText(draft, rawByServer, ["RoFake000001"]), []);
});
