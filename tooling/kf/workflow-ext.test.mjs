// Offline checks for workflow-ext.mjs (no Kissflow calls): build the rebase probe IR with the engine, apply the
// extensions, and assert the stored shapes the live probes proved (research/14-rebase-probes.md).
// usage: node --test tooling/kf/workflow-ext.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { applyExt, setCondition, fixFunctionCategories } from "./workflow-ext.mjs";
import { rebaseIR, EXT, R } from "./probe/rebase-ir.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { normalizeIR, buildApp } = await import(join(ROOT, "engine", "builders.mjs"));
const blobs = () => {
  const ir = normalizeIR({ ...rebaseIR(), app: { name: "t", id: "T_A00" } }, { pageMode: "none" });
  return Object.fromEntries(buildApp(ir, {}).artifacts.filter((a) => a.type === "process").map((a) => [a.blob[a.id].Name, a.blob]));
};
const vals = (b) => Object.values(b).filter((x) => x && typeof x === "object");
const act = (b, n) => vals(b).find((a) => a.Kind === "Activity" && a.Name === n);

test("Field assignees: Resource{ValueType Field} with Field::Resource back-ref; AppRole kept on the combined step", () => {
  const b = blobs()[R.route];
  applyExt(b, EXT[R.route]);
  const res = (n) => act(b, n)["Activity::Resource"].map((id) => b[id]);
  assert.deepEqual(res("Field user step").map((r) => [r.ValueType, r.Field]), [["Field", "L1_Approver"]]);
  assert.deepEqual(res("Field plus role step").map((r) => r.ValueType).sort(), ["AppRole", "Field"]);
  assert.deepEqual(res("Initiator step").map((r) => r.Field), ["_created_by"]);
  assert.ok(b.L1_Approver["Field::Resource"].length === 2);
});

test("goto: GotoTask after the anchor, Goto → target, target back-ref, compiled condition", () => {
  const b = blobs()[R.loops];
  applyExt(b, EXT[R.loops]);
  const g = vals(b).find((a) => a.NodeType === "GotoTask");
  const target = act(b, "Finance review");
  assert.equal(g.Goto, target.Id);
  assert.deepEqual(target["Goto::Activity"], [g.Id]);
  const order = b[g.ProcessDef]["ProcessDef::Activity"];
  assert.equal(order[order.indexOf(act(b, "Finance branches").Id) + 1], g.Id);
  assert.equal(b[g["Activity::Expression"][0]].ExpressionStr, "Rework_Code = 1");
});

test("SLA: SLA{ActivityDefaultSLA} with a minutes expression", () => {
  const b = blobs()[R.twin];
  applyExt(b, EXT[R.twin]);
  const a = act(b, "Approval level 1");
  const sla = b[a["ActivityDefaultSLA::SLA"][0]];
  assert.equal(sla.ActivityDefaultSLA, a.Id);
  assert.equal(b[sla["SLA::Expression"][0]].ExpressionStr, "SLA_Days * 60 * 24");
});

test("Reject button: Hidden permission per step, none where it is shown", () => {
  const b = blobs()[R.perms];
  applyExt(b, EXT[R.perms]);
  const col = vals(b).find((c) => c.Kind === "Column" && c.Type === "Button" && c.Name === "Reject");
  const hiddenAt = col["Column::Permission"].map((p) => b[b[p].Activity].Name).sort();
  assert.deepEqual(hiddenAt, ["Approval level 1", "Post approval"]);
});

test("function categories: NOT/ISBLANK on a User field, HAS on a Multiselect get the stored Category", () => {
  const all = blobs();
  const r = all[R.route];
  setCondition(r, "Blank field step", "NOT(ISBLANK(L3_Approver))");
  assert.equal(fixFunctionCategories(r), 2);
  const nodes = vals(r).filter((n) => n.Kind === "Node" && /^(NOT|ISBLANK)$/.test(n.Value));
  assert.deepEqual(nodes.map((n) => [n.Value, n.Category, n.DataType]).sort(), [["ISBLANK", "User", "Boolean"], ["NOT", "Boolean", "Boolean"]]);
  const l = all[R.loops];
  assert.equal(fixFunctionCategories(l), 2);
  assert.ok(vals(l).filter((n) => n.Value === "HAS").every((n) => n.Category === "StringList"));
});

test("send-back targets: the stored shape (Permission IsSendbackEnabled + SendBackActivity → target, target back-ref); Hidden; idempotent", async () => {
  const { setSendBack } = await import("./workflow-ext.mjs");
  const b = blobs()[R.perms];
  setSendBack(b, { "Approval level 2": ["Approval level 1", "Request"], "Post approval": "Hidden" });
  const once = structuredClone(b);
  setSendBack(b, { "Approval level 2": ["Approval level 1", "Request"], "Post approval": "Hidden" });
  assert.deepEqual(b, once, "a second pass changes nothing");
  const col = vals(b).find((c) => c.Kind === "Column" && c.Type === "Button" && c.Name === "Send back");
  const perms = col["Column::Permission"].map((p) => b[p]);
  const l2 = perms.find((p) => b[p.Activity].Name === "Approval level 2");
  assert.equal(l2.IsSendbackEnabled, true);
  assert.equal(l2.Permission, undefined);
  const targets = l2["Permission::SendBackActivity"].map((s) => b[s]);
  assert.deepEqual(targets.map((s) => [s.Kind, s.Name, s.Permission === l2.Id]).sort(), [["SendBackActivity", "Approval level 1", true], ["SendBackActivity", "Request", true]]);
  for (const s of targets) assert.ok(b[s.Activity]["Activity::SendBackActivity"].includes(s.Id));
  assert.equal(perms.find((p) => b[p.Activity].Name === "Post approval").Permission, "Hidden");
  setSendBack(b, { "Approval level 2": null });
  assert.ok(!vals(b).some((x) => x.Kind === "SendBackActivity"), "null restores the default and drops the targets");
  assert.ok(!act(b, "Request")["Activity::SendBackActivity"]?.length);
});
