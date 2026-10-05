// Offline checks for rebase T1.1 (no Kissflow calls): the IR patch is applied and idempotent, the engine validates
// the IR, the T1.1 runner's offline plan passes its gates, and apply-ir's draft fix re-homes function nodes.
// usage: node --test tooling/kf/rebase-t11.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { patchSpec, SPEC, NEW_FORMS, NEW_LISTS, FIELD_ADDS, HIDES, newPermissions } from "./rebase-t11-ir.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const { normalizeIR } = await import(join(ROOT, "engine", "builders.mjs"));
const { validateIR } = await import(join(ROOT, "engine", "ir.mjs"));
const spec = () => JSON.parse(readFileSync(SPEC, "utf8"));

test("app-spec.json carries the whole T1.1 patch (re-running it changes nothing)", () => {
  assert.deepEqual(patchSpec(spec()), []);
});

test("13 new dataforms, 41 new lists, every list and flow PG-prefixed, every Select bound to a defined list", () => {
  const ir = spec();
  assert.equal(NEW_FORMS.length, 13);
  assert.equal(NEW_LISTS.length, 41);
  const lists = new Set(ir.lists.map((l) => l.name));
  for (const f of NEW_FORMS) {
    assert.match(f.name, /^PG /);
    const live = ir.forms.find((x) => x.name === f.name);
    assert.ok(live && live.flowType === "Form", f.name);
    assert.ok(live.fields[0].required && live.fields[0].type === "Text", `${f.name}: a required Text title first`);
  }
  for (const f of ir.forms) for (const x of f.fields) if (x.type === "Select" || x.type === "Multiselect") assert.ok(lists.has(x.referredList), `${f.name}.${x.id} → ${x.referredList}`);
  for (const [n] of NEW_LISTS) assert.match(n, /^PG /);
});

test("additions are optional and new; P8 hides keep the old field (id, type) and name a replacement that exists", () => {
  const ir = spec();
  for (const [fn, adds] of Object.entries(FIELD_ADDS)) for (const a of adds) assert.ok(!a.required, `${fn}.${a.id} must be optional`);
  for (const [fn, hides] of Object.entries(HIDES)) {
    const f = ir.forms.find((x) => x.name === fn);
    for (const [id, by] of Object.entries(hides)) {
      const old = f.fields.find((x) => x.id === id);
      assert.ok(old?.native_hidden, `${fn}.${id} hidden`);
      for (const r of by) assert.ok(f.fields.some((x) => x.id === r && !x.native_hidden), `${fn}: replacement ${r}`);
    }
  }
});

test("grants: only on the new flows; internal roles read; nobody but each session writes the Notification Log; no Delete beyond it", () => {
  const ps = newPermissions();
  const created = new Set(NEW_FORMS.map((f) => f.name));
  assert.ok(ps.every((p) => created.has(p.model)));
  const editable = ps.filter((p) => p.level === "Editable");
  assert.ok(editable.every((p) => p.model === "PG Notification Log" && p.scope === "my"));
  for (const f of NEW_FORMS) if (f.name !== "PG Notification Log") for (const r of ["Trade Marketing", "Commercial Finance", "Approver", "Field Merchandiser", "Claims Analyst", "Executive"]) assert.ok(ps.some((p) => p.model === f.name && p.role === r && p.level === "ReadOnly"), `${r} reads ${f.name}`);
  assert.equal(ps.length, 86);
});

test("the engine validates the IR with no errors", () => {
  const x = spec();
  x.automations = []; x.pages = []; delete x.integration_notes;
  const v = validateIR(normalizeIR({ ...x, app: { ...x.app, id: "Promotion_Management_POC_A00" } }));
  assert.deepEqual(v.issues.filter((i) => i.level === "error").map((i) => `${i.code}: ${i.msg}`), []);
});

test("the T1.1 runner's offline plan passes (gates, base = live manifest, append-only diff, subset = full build)", () => {
  // pinned to the T1.1 IR (1da05b4): since rebase T2.1 the working app-spec.json also reshapes PG Promotion, which the
  // T1.1 runner rightly refuses; T2.1 has its own runner (apply-rebase-t21.mjs, rebase-t21.test.mjs)
  const out = execFileSync("node", [join(HERE, "apply-rebase-t11.mjs"), "--offline", "--next-ref", "1da05b4"], { cwd: ROOT, encoding: "utf8" });
  assert.match(out, /IR gates: 0 problem\(s\); 13 new flow\(s\)/);
  assert.match(out, /blobs equal to the full build: yes/);
  assert.match(out, /offline plan OK/);
});

test("apply-ir's draft fix re-homes NOT / ISBLANK function nodes (rebase probes P3b, P6)", async () => {
  const { fixDraftNodes } = await import("./apply-ir.mjs");
  const blob = {
    Root: "M", M: { Id: "M", Kind: "Model" },
    L3: { Id: "L3", Kind: "Field", Type: "MultiUser" },
    n1: { Id: "n1", Kind: "Node", Type: "Function", Value: "NOT", Category: "Logical", DataType: "Boolean", "Node::Node": ["n2"] },
    n2: { Id: "n2", Kind: "Node", Type: "Function", Value: "ISBLANK", Category: "String", DataType: "Boolean", "Node::Node": ["n3"] },
    n3: { Id: "n3", Kind: "Node", Type: "Field", Field: "L3" },
  };
  assert.deepEqual(fixDraftNodes(blob), { comparisons: 0, functions: 2 });
  assert.equal(blob.n1.Category, "Boolean");
  assert.equal(blob.n2.Category, "UserList");
  assert.deepEqual(fixDraftNodes(blob), { comparisons: 0, functions: 0 });
});

test("merge3 is idempotent: a re-run over an applied draft (object arrays such as LookupField included) changes nothing", async () => {
  if (!process.argv.includes("--offline")) process.argv.push("--offline"); // import the runner without network setup
  const R = await import("./apply-rebase-t11.mjs");
  const base = JSON.parse(execFileSync("git", ["show", "491a9fb:runs/promotion-governance/app-spec.json"], { cwd: ROOT, maxBuffer: 1 << 26 }).toString());
  const next = spec();
  for (const [id, hides] of [["PG_Retail_Partner_A00", ["Retail_Group"]], ["PG_Authority_Matrix_A00", ["Mechanic", "Required_Authority_Level", "Required_Authority_Level_Code"]], ["PG_Principal_A00", []]]) {
    const oldB = R.artifactsOf(base).find((a) => a.id === id).blob, newB = structuredClone(R.artifactsOf(next).find((a) => a.id === id).blob);
    const cols = R.applyHides(newB, hides);
    const diff = R.entityDiff(oldB, newB, new Set(cols.map((c) => `${c}.IsHidden`)));
    assert.deepEqual(diff.refused, []);
    const first = R.merge3(diff, newB, structuredClone(oldB));
    assert.deepEqual([first.conflicts, first.dangling], [[], []]);
    const again = R.merge3(diff, newB, structuredClone(first.merged));
    assert.deepEqual(again.merged, first.merged, `${id}: second merge changed the draft`);
    for (const c of cols) assert.equal(first.merged[c].IsHidden, true);
  }
});
