// Offline checks for rebase T2.1 (no Kissflow calls): the PG Trade Activity blueprint is in the IR and idempotent, its
// steps equal the app's stage map, the built graph passes checkGraph (and checkGraph is not vacuous), the workflow-ext
// pass and apply-ir's draft transform are idempotent, the T2.1 runner's offline plan passes, and TRADE-ACTIVITY.md is
// the current rendering of the IR.
// usage: node --test tooling/kf/rebase-t21.test.mjs   (PG_APP_DIR=<main checkout>/app to point elsewhere)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";
import { applyExt } from "./workflow-ext.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const APP = resolve(process.env.PG_APP_DIR || join(ROOT, "..", "Promotion Management", "app"));
const spec = () => JSON.parse(readFileSync(T21.SPEC, "utf8"));
const vals = (b) => Object.values(b).filter((x) => x && typeof x === "object");
const built = () => { const ir = spec(); return { ir, form: ir.forms.find((f) => f.name === T21.FLOW), ...T21.buildAll(ir) }; };
const actOf = (b, name) => vals(b).find((a) => a.Kind === "Activity" && a.Name === name);

// the IR live since T3.5 (1aa91aa): since rebase T4.1/T5.1 the working app-spec.json ANDs the dates-only revise gate onto
// 7 PG Trade Activity conditions (rebase-t45-ir.mjs), which a re-run of the T2.1 patch would undo by design
const t31Applied = () => JSON.parse(execFileSync("git", ["show", "1aa91aa:runs/promotion-governance/app-spec.json"], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
test("app-spec.json carries the whole T2.1 patch (re-running it changes nothing); display names set, ids and IR names kept", () => {
  const ir = spec();
  assert.deepEqual(T21.patchSpec(t31Applied()), []);
  const flow = ir.forms.find((f) => f.name === T21.FLOW), line = ir.forms.find((f) => f.name === T21.LINE);
  assert.equal(flow.displayName, "PG Trade Activity");
  assert.equal(line.displayName, "PG Activity Line");
  assert.equal(flow.id, undefined, "the flow id stays PG_Promotion_A00 (derived from the IR name)");
  for (const f of [...T21.HEADER_FIELDS, ...T21.LINE_FIELDS]) assert.ok(!f.required, `${f.id} is optional in Kissflow`);
  assert.equal(flow.fields.find((f) => f.id === "Support_Envelope").required, undefined);
  assert.equal(line.fields.find((f) => f.id === "Plan_Change").name, "Change Request");
  for (const g of T21.GRANT_CHANGES) assert.equal(ir.permissions.find((p) => p.role === g.role && p.model === g.model).level, g.level);
});

test("steps ↔ stage codes: Start, 38 user tasks and End, every code and neutral native name equals the app's PG Stage Map", { skip: !existsSync(join(APP, "src/seed/stageMap.ts")) && `app checkout not found at ${APP}` }, () => {
  const src = readFileSync(join(APP, "src/seed/stageMap.ts"), "utf8");
  const appRows = Object.fromEntries([...src.matchAll(/\["(ACT\.[A-Z0-9_]+)",\s*"[^"]*",\s*"[a-z_]+",\s*("([^"]*)"|null)/g)].map((m) => [m[1], m[3] ?? null]));
  for (const n of [1, 2, 3, 4]) { appRows[`ACT.L${n}`] = `Approval level ${n}`; appRows[`ACT.L${n}_OD`] = `Approval level ${n} – overdue`; } // built by levelRows() in the app
  assert.equal(appRows["ACT.ROUTE"], null, "ACT.ROUTE is not a Kissflow step");
  delete appRows["ACT.ROUTE"];
  assert.deepEqual(T21.EXPECTED_STAGES, appRows);
  const steps = T21.flatSteps(spec().forms.find((f) => f.name === T21.FLOW).workflow.steps);
  assert.deepEqual(Object.fromEntries(steps.map((s) => [s.stage_code, s.name])), appRows);
  assert.equal(steps.length, 40);
});

test("the built graph passes every check (conditions compiled, assignees, buttons, send-back, gotos, permissions, validators)", () => {
  const { ta, form } = built();
  assert.deepEqual(T21.checkGraph(ta.blob, form), []);
});

test("design rules on the built graph: twins, field assignees with NOT(ISBLANK()), Reject only at ACT.CANCELLED, POST_APPR read-only, 4 loops", () => {
  const { ta } = built();
  const b = ta.blob;
  for (const n of [1, 2, 3, 4]) {
    const twin = actOf(b, `Approval level ${n} – overdue`);
    assert.deepEqual(twin["Activity::Resource"].map((r) => b[r].Field).sort(), [`Level_${n}_Approver`, `Level_${n}_Escalation`].sort());
    assert.match(b[twin["Activity::Expression"][0]].ExpressionStr, new RegExp(`SLA_Breached_L${n} = "Yes"`));
    const lvl = actOf(b, `Approval level ${n}`);
    assert.match(b[lvl["Activity::Expression"][0]].ExpressionStr, new RegExp(`NOT\\(ISBLANK\\(Level_${n}_Approver\\)\\)`));
    assert.equal(b[b[lvl["ActivityDefaultSLA::SLA"][0]]["SLA::Expression"][0]].ExpressionStr, "Approval_SLA_Days * 60 * 24");
  }
  const reject = vals(b).find((c) => c.Kind === "Column" && c.Type === "Button" && c.Name === "Reject");
  const shown = vals(b).filter((a) => a.Kind === "Activity" && a.NodeType === "UserTask" && !reject["Column::Permission"].some((p) => b[p].Activity === a.Id)).map((a) => a.Name);
  assert.deepEqual(shown, ["Cancelled"]);
  const post = actOf(b, "Posting approval");
  assert.ok(post["Activity::Permission"].map((p) => b[p]).filter((p) => b[p.Column]?.Type !== "Button").every((p) => p.Permission === "ReadOnly"));
  assert.equal(vals(b).filter((a) => a.NodeType === "GotoTask").length, 4);
  assert.equal(vals(b).filter((a) => a.NodeType === "Parallel").length, 1);
  // function nodes carry the stored categories after the ext pass (probes P3b, P6)
  const isblank = vals(b).filter((n) => n.Kind === "Node" && n.Value === "ISBLANK");
  assert.ok(isblank.length >= 12 && isblank.every((n) => ["User", "UserList"].includes(n.Category) && n.DataType === "Boolean"));
  assert.ok(vals(b).filter((n) => n.Kind === "Node" && n.Value === "NOT").every((n) => n.Category === "Boolean"));
  assert.ok(vals(b).filter((n) => n.Kind === "Node" && n.Value === "HAS").every((n) => n.Category === "StringList"));
});

test("checkGraph is not vacuous: it catches a missing NOT(ISBLANK()), a degraded condition, a shown Reject, a 3-argument AND and a wrong step name", () => {
  const { ir, form } = built();
  const mutate = (fn) => { const f = structuredClone(form); fn(f); const x = structuredClone(ir); x.forms[x.forms.findIndex((y) => y.name === T21.FLOW)] = f; return T21.checkGraph(T21.buildAll(x).ta.blob, f); };
  const L2 = (f) => f.workflow.steps.find((s) => s.stage_code === "ACT.L2");
  assert.ok(mutate((f) => { L2(f).condition = T21.LIVE; }).some((p) => /ACT\.L2: every assignee may be blank/.test(p)));
  assert.ok(mutate((f) => { L2(f).condition = `${T21.LIVE} = = 1`; }).some((p) => /ACT\.L2: condition not compiled/.test(p)));
  const { ta } = built();
  const b = structuredClone(ta.blob);
  const rejectCol = vals(b).find((c) => c.Kind === "Column" && c.Type === "Button" && c.Name === "Reject");
  const l2 = actOf(b, "Approval level 2");
  const pid = rejectCol["Column::Permission"].find((p) => b[p].Activity === l2.Id);
  b[pid].Permission = "Editable";
  assert.ok(T21.checkGraph(b, form).some((p) => /ACT\.L2: Reject must be Hidden/.test(p)));
  const and = vals(b).find((n) => n.Kind === "Node" && n.Value === "AND");
  and["Node::Node"].push(and["Node::Node"][0]);
  assert.ok(T21.checkGraph(b, form).some((p) => /AND node .* has 3 arguments/.test(p)));
  assert.ok(mutate((f) => { f.workflow.steps.find((s) => s.stage_code === "ACT.REVIEW").name = "Close-out"; }).some((p) => /ACT\.REVIEW: step "Close-out" is not the stage map's native name/.test(p)));
  assert.ok(mutate((f) => { L2(f).field_permissions.Scope = "Editable"; }).some((p) => /ACT\.L2 \(Remarks only\) can edit/.test(p)));
});

test("the workflow-ext pass and apply-ir's draft transform are idempotent and key on the process model id", async () => {
  const { ir, form, ta } = built();
  const again = structuredClone(ta.blob);
  applyExt(again, T21.extOf(form));
  assert.deepEqual(again, ta.blob, "a second applyExt changes nothing");
  const { draftTransform } = await import("./apply-ir.mjs");
  const raw = T21.buildAll(ir, { ext: false }).ta.blob;
  const t1 = draftTransform(raw, { [T21.FLOW_ID]: T21.extOf(form) });
  assert.ok(t1.ext && t1.ext["send back"]);
  assert.deepEqual(raw, ta.blob, "the apply path's transform yields the same draft as buildAll");
  const t2 = draftTransform(raw, { [T21.FLOW_ID]: T21.extOf(form) });
  assert.deepEqual([t2.comparisons, t2.functions], [0, 0]);
  assert.deepEqual(raw, ta.blob);
  const other = { Root: "X_A00", X_A00: { Id: "X_A00", Kind: "Model" } };
  assert.equal(draftTransform(other, { [T21.FLOW_ID]: T21.extOf(form) }).ext, null, "other flows are untouched");
});

test("the T2.1 runner's offline plan passes (IR gates, other flows unchanged, base = apply-state, graph, line append-only, replace plan)", () => {
  // pinned to the T2.1 IR as applied by T2.5 (46b3bdc) and the manifest as committed before T2.5 rewrote it (713645f):
  // since rebase T3.1 the working app-spec.json also changes PG Claim, PG Settlement, PG Dispute and grants, which the
  // T2.1 gates refuse by design
  const out = execFileSync("node", [join(HERE, "apply-rebase-t21.mjs"), "--offline", "--next-ref", "46b3bdc", "--manifest-at", "713645f"], { cwd: ROOT, encoding: "utf8" });
  assert.match(out, /IR gates: 0 problem\(s\); validateIR 0 error\(s\)/);
  assert.match(out, /other flows unchanged: yes; base = apply-state: PG_Promotion_A00 yes .*PG_Promotion_Line_A00 yes/);
  assert.match(out, /checks: 0 problem\(s\)/);
  assert.match(out, /refused 0/);
  assert.match(out, /offline plan OK/);
  assert.throws(() => execFileSync("node", [join(HERE, "apply-rebase-t21.mjs"), "--apply"], { cwd: ROOT, encoding: "utf8", stdio: "pipe" }), /status 2|T2\.1 has no write path/);
});

test("TRADE-ACTIVITY.md is the current rendering of the IR", () => {
  assert.equal(readFileSync(T21.DOC, "utf8"), T21.renderDoc(spec()) + "\n");
});
