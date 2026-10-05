// Offline checks for rebase T1.5 (no Kissflow calls): the seeding map's configuration vocabularies are the app's own
// (CONFIG_LABELS and V.packCadence, bundled from the main checkout like export-seed.mjs does), every configuration
// collection is mapped onto the T1.1 flow the app's writer uses, and every label is an item of its IR list.
// usage: node --test tooling/kf/seed/seed-config.test.mjs   (PG_APP_DIR=<main checkout>/app to point elsewhere)
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { V, COLLECTIONS } from "./mapping.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = resolve(process.env.PG_APP_DIR || join(ROOT, "..", "Promotion Management", "app"));
const IR = JSON.parse(readFileSync(join(ROOT, "runs/current/app-spec.json"), "utf8"));
const LISTS = new Map(IR.lists.map((l) => [l.name, new Set(l.items)]));
const FORMS = new Map(IR.forms.map((f) => [f.name, f]));

// the 15 configuration collections (app ConfigWorld) → the flow the app's writer (forward.ts) puts them on
const CONFIG_FLOWS = {
  legalEntities: "PG Legal Entity", salesUnits: "PG Sales Unit", activityTypes: "PG Activity Type", approvalRules: "PG Authority Matrix", approverDirectory: "PG Approver Directory",
  delegations: "PG Delegation", notificationRules: "PG Notification Rule", notificationLog: "PG Notification Log", stageMap: "PG Stage Map", taxClasses: "PG Tax Class", glAccounts: "PG GL Account",
  postingRules: "PG Posting Rule", principalMargins: "PG Principal Margin", disputeRoutes: "PG Dispute Route", policySettings: "PG Policy"
};

test("every configuration collection is mapped onto its T1.1 flow, keyed by the app reader's business key field", () => {
  const BUSINESS_KEY = {
    "PG Legal Entity": "Entity_Name", "PG Sales Unit": "Unit_Name", "PG Activity Type": "Type_Name", "PG Authority Matrix": "Rule_Name", "PG Approver Directory": "Directory_Key", "PG Delegation": "Delegation_Title",
    "PG Notification Rule": "Rule_Code", "PG Notification Log": "Log_Subject", "PG Stage Map": "Stage_Code", "PG Tax Class": "Tax_Class_Name", "PG GL Account": "GL_Name", "PG Posting Rule": "Rule_Label",
    "PG Principal Margin": "Margin_Label", "PG Dispute Route": "Route_Name", "PG Policy": "Policy_Key"
  };
  for (const [coll, flow] of Object.entries(CONFIG_FLOWS)) {
    const spec = COLLECTIONS[coll];
    assert.ok(spec, `${coll} is mapped`);
    assert.equal(spec.flow, flow, coll);
    assert.deepEqual(spec.key, [BUSINESS_KEY[flow]], coll);
    for (const fid of Object.keys(spec.fields)) assert.ok(FORMS.get(flow).fields.some((f) => f.id === fid), `${flow}.${fid} exists in the IR`);
  }
});

test("every configuration label is an item of the IR list its fields use", () => {
  const used = new Map(); // V.config key → list name, from the map's own field specs
  for (const spec of Object.values(COLLECTIONS)) for (const fs of Object.values(spec.fields || {})) {
    if ((fs.t !== "list" && fs.t !== "multi") || !fs.map) continue;
    const key = Object.entries(V.config).find(([, m]) => m === fs.map)?.[0];
    if (key) used.set(`${key}|${fs.list}`, [key, fs.list]);
  }
  assert.ok(used.size >= 30, `config vocabularies in use: ${used.size}`);
  for (const [key, list] of used.values()) for (const label of Object.values(V.config[key])) assert.ok(LISTS.get(list)?.has(label), `${key}: "${label}" is an item of ${list}`);
});

test("the map's configuration vocabularies equal the app's CONFIG_LABELS and V.packCadence", { skip: !existsSync(join(APP, "src/domain/types/config.ts")) && `app checkout not found at ${APP}` }, async () => {
  const esbuild = createRequire(join(APP, "package.json"))("esbuild");
  const tmp = mkdtempSync(join(tmpdir(), "pg-seed-labels-"));
  try {
    const out = join(tmp, "labels.mjs");
    await esbuild.build({
      stdin: { contents: 'export { CONFIG_LABELS } from "@/domain/types"; export { V } from "@/services/kissflow/vocab";', resolveDir: join(APP, "src"), loader: "ts" },
      bundle: true, format: "esm", platform: "node", target: "node20", outfile: out, alias: { "@": join(APP, "src") }, logLevel: "error"
    });
    const app = await import(pathToFileURL(out).href);
    assert.deepEqual(V.config, JSON.parse(JSON.stringify(app.CONFIG_LABELS)));
    assert.deepEqual(V.packCadence, { ...app.V.packCadence });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
