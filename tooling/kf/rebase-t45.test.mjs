// Offline checks for rebase T4.1 + T5.1 (no Kissflow calls): the Phase 4 and 5 IR is in app-spec.json and idempotent;
// the three new graphs equal the app's stage map rows and pass their checks (which are not vacuous); every Phase 4 write
// on PG Trade Activity and PG Deduction is already permitted; the runner's IR gates and offline plan pass; the engine
// draft-PUT hook takes a function; PHASE45-FLOWS.md is the current rendering of the IR.
// usage: node --test tooling/kf/rebase-t45.test.mjs   (PG_APP_DIR=<main checkout>/app to point elsewhere)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";
import * as T31 from "./rebase-t31-ir.mjs";
import * as T45 from "./rebase-t45-ir.mjs";
import { irGates, taGateGate, planTaGate, wordIdsOf } from "./apply-rebase-t45.mjs";
import { remap } from "./apply-rebase-t21.mjs";
import { repairText } from "./apply-rebase-t35.mjs";
import { draftTransform } from "./apply-ir.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const APP = resolve(process.env.PG_APP_DIR || join(ROOT, "..", "Promotion Management", "app"));
const spec = () => JSON.parse(readFileSync(T45.SPEC, "utf8"));
const base = () => JSON.parse(execFileSync("git", ["show", `${T45.BASE_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
const vals = (b) => Object.values(b).filter((x) => x && typeof x === "object");
const actOf = (b, name) => vals(b).find((a) => a.Kind === "Activity" && a.Name === name);

test("app-spec.json carries the whole T4.1/T5.1 patch (re-running it changes nothing); earlier patches hold; every Select and Reference bound", () => {
  const ir = spec();
  assert.deepEqual(T45.patchSpec(structuredClone(ir)), []);
  assert.deepEqual(T31.patchSpec(structuredClone(ir)), [], "the T3.1 patch still holds");
  const t21 = structuredClone(ir);
  assert.deepEqual(T21.patchSpec(t21), [`${T21.FLOW} workflow → 40 steps (+1 parallel), 4 gotos`], "the T2.1 patch would only undo the revise gate");
  assert.deepEqual(T45.patchSpec(t21).filter((c) => /revise gate/.test(c)).length, T45.REVISE_GATE_STEPS.length);
  const lists = new Set(ir.lists.map((l) => l.name)), flows = new Set(ir.forms.map((x) => x.name));
  for (const n of T45.NEW_FLOW_NAMES) {
    const f = ir.forms.find((x) => x.name === n);
    assert.ok(f && f.description.length <= 250, `${n} present, description ≤ 250`);
    assert.deepEqual(f.fields.filter((x) => x.required).map((x) => x.id), [f.fields[0].id], `${n}: only the title is required`);
    for (const x of f.fields) {
      if (/Select/.test(x.type)) assert.ok(lists.has(x.referredList), `${n}.${x.id} → ${x.referredList}`);
      if (x.type === "Reference") assert.ok(flows.has(x.ref) && x.lookup?.length, `${n}.${x.id} → ${x.ref}`);
      assert.ok(!["Status", "Description"].includes(x.id), `${n}.${x.id}: system-like id (D72)`);
    }
  }
  assert.ok(ir.permissions.every((p) => ["Editable", "ReadOnly"].includes(p.level)));
});

test("steps ↔ stage codes: CHG, AGR and REB native names equal the app's PG Stage Map rows (AGR.AMEND is not a step)", { skip: !existsSync(join(APP, "src/seed/stageMap.ts")) && `app checkout not found at ${APP}` }, () => {
  const src = readFileSync(join(APP, "src/seed/stageMap.ts"), "utf8");
  const rowsOf = (p) => Object.fromEntries([...src.matchAll(new RegExp(`\\["(${p}\\.[A-Z_0-9]+)",\\s*"[^"]*",\\s*"[a-z_]+",\\s*("([^"]*)"|null)`, "g"))].map((m) => [m[1], m[3] ?? null]));
  const agr = rowsOf("AGR");
  assert.equal(agr["AGR.AMEND"], null);
  delete agr["AGR.AMEND"];
  const ir = spec();
  for (const [name, rows] of [[T45.CHG, rowsOf("CHG")], [T45.AGR, agr], [T45.REB, rowsOf("REB")]]) {
    assert.deepEqual(T45.EXPECTED[name], rows, `${name} vs the stage map`);
    const steps = ir.forms.find((f) => f.name === name).workflow.steps.filter((s) => s.stage_code);
    assert.deepEqual(Object.fromEntries(steps.map((s) => [s.stage_code, s.name])), rows);
  }
});

test("the built graphs pass every check; design rules hold; the checks are not vacuous", () => {
  const ir = spec(), b = T45.buildAll(ir);
  const form = (n) => ir.forms.find((f) => f.name === n);
  for (const n of T45.PROCESSES) assert.deepEqual(T45.checkProcessGraph(b.procs[n].blob, form(n)), [], n);
  const ab = b.procs[T45.AGR].blob;
  assert.deepEqual(actOf(ab, "Approval level 1")["Activity::Resource"].map((r) => ab[r].Field), ["Level_1_Approver"]);
  assert.equal(ab[actOf(ab, "Back to approval level 1 after principal return").Goto].Name, "Approval level 1");
  assert.ok(vals(ab).filter((n) => n.Kind === "Node" && n.Value === "ISBLANK").every((n) => n.Category === "UserList" && n.DataType === "Boolean"));
  const mutate = (n, fn) => { const x = structuredClone(ir); const f = x.forms.find((y) => y.name === n); fn(f); return T45.checkProcessGraph(T45.buildAll(x).procs[n].blob, f); };
  const S = (f, c) => f.workflow.steps.find((s) => s.stage_code === c);
  assert.ok(mutate(T45.AGR, (f) => { S(f, "AGR.L1").condition = 'Principal_Approval_Required = "Yes"'; }).some((p) => /without NOT\(ISBLANK\(Level_1_Approver\)\)/.test(p)));
  assert.ok(mutate(T45.AGR, (f) => { S(f, "AGR.EXPIRED").condition = undefined; }).some((p) => /superseded/.test(p)));
  assert.ok(mutate(T45.AGR, (f) => { S(f, "AGR.L2").field_permissions.Agreement = "Editable"; }).some((p) => /AGR\.L2/.test(p)));
  assert.ok(mutate(T45.AGR, (f) => { S(f, "AGR.ACTIVE").name = "Live"; }).some((p) => /stage map/.test(p)));
  assert.ok(mutate(T45.CHG, (f) => { f.workflow.steps.splice(1, 1); }).some((p) => /no task step/.test(p)));
  assert.ok(mutate(T45.REB, (f) => { S(f, "REB.POST_APPR").field_permissions.Settlement = "Editable"; }).some((p) => /REB\.POST_APPR edits beyond Comments/.test(p)));
  const rb = structuredClone(b.procs[T45.REB].blob);
  const reject = vals(rb).find((c) => c.Kind === "Column" && c.Type === "Button" && c.Name === "Reject");
  rb[reject["Column::Permission"].find((p) => rb[p].Activity === actOf(rb, "Posting approval").Id)].Permission = "Editable";
  assert.ok(T45.checkProcessGraph(rb, form(T45.REB)).some((p) => /REB\.POST_APPR: Reject must be Hidden/.test(p)));
});

test("Phase 4 writes are all permitted on the unchanged PG Trade Activity and PG Deduction graphs; the audit catches a change", () => {
  const ir = spec();
  assert.deepEqual(T45.auditPhase4(ir, T45.buildAll(ir)), []);
  const x = structuredClone(ir);
  const appr = T21.flatSteps(x.forms.find((f) => f.name === T21.FLOW).workflow.steps).find((s) => s.stage_code === "ACT.APPROVED");
  appr.field_permissions[T21.nameOf("Revise_Requested")] = "ReadOnly";
  assert.ok(T45.auditPhase4(x, T45.buildAll(x)).some((p) => /ACT\.APPROVED: Revise_Requested is ReadOnly/.test(p)));
});

test("PG Trade Activity: only the 7 gated conditions change (each the live condition AND the dates-only revise gate); the live patch moves nothing else; the gates catch more", () => {
  const b = base(), next = spec();
  const bt = b.forms.find((f) => f.name === T21.FLOW), nt = next.forms.find((f) => f.name === T21.FLOW);
  assert.deepEqual(taGateGate(bt, nt), []);
  const c = (code) => nt.workflow.steps.find((s) => s.stage_code === code).condition;
  assert.equal(c("ACT.L2"), `AND(${bt.workflow.steps.find((s) => s.stage_code === "ACT.L2").condition}, OR(NOT(${T45.DATES_REVISE}), ISBLANK(Level_1_Approver)))`);
  assert.match(c("ACT.L4"), /AND\(ISBLANK\(Level_1_Approver\), AND\(ISBLANK\(Level_2_Approver\), ISBLANK\(Level_3_Approver\)\)\)\)\)$/);
  assert.ok(c("ACT.PRINCIPAL").endsWith(`NOT(${T45.DATES_REVISE}))`));
  assert.equal(c("ACT.L1"), bt.workflow.steps.find((s) => s.stage_code === "ACT.L1").condition, "level 1 unchanged");
  assert.deepEqual(T21.checkGraph(T45.buildAll(next).ta.blob, nt), []);
  // the live patch on the base build (stand-in for the live draft, step names restored as T2.5 did)
  const idMap = JSON.parse(readFileSync(join(ROOT, "runs/promotion-governance/apply-state/id-map.json"), "utf8"));
  const raw = T31.buildAll(b).ta.blob, live = remap(raw, idMap.genToServer);
  repairText(live, raw, wordIdsOf(idMap.genToServer));
  const tp = planTaGate(live, nt);
  assert.deepEqual(tp.changed, T45.REVISE_GATE_STEPS);
  assert.deepEqual(tp.drift, []);
  assert.ok(tp.otherUnchanged);
  assert.deepEqual(T21.checkGraph(tp.blob, nt), []);
  assert.deepEqual(planTaGate(tp.blob, nt).changed, [], "idempotent");
  // not vacuous
  const x = structuredClone(nt); x.workflow.steps.find((s) => s.stage_code === "ACT.L3").condition = T21.LIVE;
  assert.ok(taGateGate(bt, x).some((p) => /ACT\.L3: condition is not/.test(p)));
  const y = structuredClone(nt); y.workflow.steps.find((s) => s.stage_code === "ACT.EXEC").condition += " ";
  assert.ok(taGateGate(bt, y).some((p) => /changed beyond the revise-gate conditions/.test(p)));
  assert.ok(planTaGate(live, y).drift.some((p) => /ACT\.EXEC/.test(p)));
});

test("IR gates: no live flow, list or grant changes; new flows, lists and grants exactly as planned (not vacuous)", () => {
  const b = base(), next = spec();
  assert.deepEqual(irGates(b, next), []);
  const bad = structuredClone(next); bad.forms.find((f) => f.name === "PG Claim").fields.pop();
  assert.ok(irGates(b, bad).some((p) => /PG Claim: changed/.test(p)));
  const bad2 = structuredClone(next); bad2.permissions.push({ role: "Field Merchandiser", model: T45.REB, level: "ReadOnly", scope: "my" });
  assert.ok(irGates(b, bad2).some((p) => /grant count/.test(p)));
  const bad3 = structuredClone(next); bad3.lists.find((l) => l.name === "PG Yes No").items.push("Maybe");
  assert.ok(irGates(b, bad3).some((p) => /list PG Yes No changed/.test(p)));
});

test("the T4.1/T5.1 runner's offline plan passes (gates, live flows unchanged, graphs, audit, engine-path builds incl. the in-PUT repairs); --apply with --offline is refused", () => {
  const out = execFileSync("node", [join(HERE, "apply-rebase-t45.mjs"), "--offline"], { cwd: ROOT, encoding: "utf8" });
  assert.match(out, /IR gates: 0 problem\(s\); validateIR 0 error\(s\)/);
  assert.match(out, /live flows unchanged \(PG Trade Activity aside\): yes/);
  assert.match(out, /PG Trade Activity revise gate: 7 condition\(s\) to patch .*; drift 0; graph checks patched 0, IR 0; nothing else moves: yes/);
  assert.match(out, /Phase 4 permission audit: 0 problem\(s\)/);
  for (const n of T45.PROCESSES) assert.match(out, new RegExp(`${n}: .*checks: 0 problem\\(s\\)`));
  assert.equal((out.match(/subset build \(engine path\) = full build: yes/g) || []).length, 7);
  assert.match(out, /PG_Trade_Agreement_A00: .*needs Activity_[a-z0-9]+\.Name repaired/, "\"Returned by principal\" restored inside the engine's PUT");
  assert.match(out, /PG_Change_Request_A00: .*needs QueryDefinition_[a-z0-9]+\.FlowType repaired/, "the reference to the live PG Promotion process typed Process");
  assert.match(out, /offline plan OK/);
  assert.throws(() => execFileSync("node", [join(HERE, "apply-rebase-t45.mjs"), "--offline", "--apply"], { cwd: ROOT, encoding: "utf8", stdio: "pipe" }), (e) => e.status === 2);
});

test("apply-ir draftTransform accepts a function (the new flow's server id is known only after PASS 1)", () => {
  const blob = { Root: "SrvX", SrvX: { Id: "SrvX", Kind: "Model", Name: "PG Change Request" } };
  const seen = [];
  draftTransform(blob, (b) => { seen.push(b[b.Root].Name); return null; });
  assert.deepEqual(seen, ["PG Change Request"]);
});

test("PHASE45-FLOWS.md is the current rendering of the IR", () => {
  assert.equal(readFileSync(T45.DOC, "utf8"), T45.renderDoc(spec()) + "\n");
});
