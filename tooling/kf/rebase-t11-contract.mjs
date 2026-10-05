#!/usr/bin/env node
// Writes runs/promotion-governance/CONFIG-FLOWS.md, the T1.1 contract for the app mapping (plan T1.3), from the IR
// patch (rebase-t11-ir.mjs) and the live read-back (apply-state/rebase-t11.json, written by apply-rebase-t11.mjs).
// Every id in the note is a read-back value; the note refuses to write if a flow or field did not read back.
// usage: node tooling/kf/rebase-t11-contract.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { NEW_FORMS, FIELD_ADDS, HIDES, LIST_APPENDS, NEW_LISTS, newPermissions } from "./rebase-t11-ir.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RUN = join(ROOT, "runs/promotion-governance");
const res = JSON.parse(readFileSync(join(RUN, "apply-state/rebase-t11.json"), "utf8"));
const ir = JSON.parse(readFileSync(join(RUN, "app-spec.json"), "utf8"));
const slugId = (n) => `${n.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "")}_A00`;
const listName = new Map([...ir.lists.map((l) => [res.lists[l.name] || slugId(l.name), l.name]), ...ir.lists.map((l) => [slugId(l.name), l.name])]);
const flowName = new Map(ir.forms.map((f) => [slugId(f.name), f.name]));
const problems = [];

function fieldRows(flow, irFields, live, only = null) {
  const out = [];
  for (const f of irFields) {
    if (only && !only.has(f.id)) continue;
    const h = live.find((x) => x.id === f.id);
    if (!h) { problems.push(`${flow}.${f.id} did not read back`); continue; }
    const target = h.list ? `list ${listName.get(h.list) || h.list} (\`${h.list}\`)` : h.ref ? `→ ${flowName.get(h.ref) || h.ref} (\`${h.ref}\`)` : "";
    out.push(`| \`${h.id}\` | ${h.type} | ${target} | ${f.required ? "yes" : ""} |`);
  }
  return out;
}
const appKey = Object.fromEntries(NEW_FORMS.map((f) => [f.name, f.app]));
const readers = (model) => newPermissions().filter((p) => p.model === model).map((p) => `${p.role} ${p.level === "Editable" ? "writes (own rows)" : "reads"}`).join(", ");

const L = [];
L.push("# Configuration flows (rebase T1.1): contract for the app mapping");
L.push("");
L.push(`Live on \`${res.app}\`, read back ${res.at.slice(0, 16).replace("T", " ")} UTC by \`tooling/kf/apply-rebase-t11.mjs\` (ids from \`apply-state/rebase-t11.json\`). Source of the IR change: \`tooling/kf/rebase-t11-ir.mjs\`. Regenerate this note with \`node tooling/kf/rebase-t11-contract.mjs\`.`);
L.push("");
L.push("**Rules for services (T1.3)**");
L.push("- Field ids below are the REST keys. Select values are the list items shown here (labels, not the app's keys); map label ↔ key in `forward.ts` / `inverse.ts`.");
L.push("- An off-list Select or Multiselect value is accepted with 200 and **silently clears the field** (P9): validate against the list before writing.");
L.push("- Multiselect values are string arrays. References are written as `{ \"_id\": \"<row id>\" }`.");
L.push("- `Config_Status` (Active / Retired) is how a row is retired: never delete. Flows that already had `Is_Active` keep it as their status.");
L.push("- The built-in Admin role writes every configuration flow natively; internal roles read; Principal and Retail Partner read Activity Type, Stage Map and Dispute Route only; every role writes its own Notification Log rows.");
L.push("- PG Authority Matrix keeps its live required fields `Rule_Name`, `Min_Amount` (write 0 for no floor) and the hidden `Required_Authority_Level` (write any list item, e.g. `None`); `Min_Amount` / `Max_Amount` are the rule's amount band.");
L.push("- Multi-valued app fields are stored as JSON text: `Recipients_JSON` (NotificationRecipient[]), `Log_JSON` (delegation log), `Value_JSON` (policy value), `Tax_Class_By_Country` (`{\"AE\":\"standard\"}`).");
L.push("");
L.push("## New flows (13 dataforms)");
L.push("");
L.push("| Flow | Id | Status | App collection (`ConfigWorld`) | Grants |");
L.push("|---|---|---|---|---|");
for (const f of NEW_FORMS) {
  const r = res.newFlows[f.name];
  if (!r) { problems.push(`${f.name}: no read-back`); continue; }
  L.push(`| ${f.name} | \`${r.id}\` | ${r.status ?? "?"} | \`${appKey[f.name]}\` | ${readers(f.name)} |`);
}
for (const f of NEW_FORMS) {
  const r = res.newFlows[f.name];
  if (!r) continue;
  L.push("");
  L.push(`### ${f.name} \`${r.id}\``);
  L.push("");
  L.push(f.description);
  L.push("");
  L.push("| Field id | Type | List / reference | Required |");
  L.push("|---|---|---|---|");
  L.push(...fieldRows(f.name, ir.forms.find((x) => x.name === f.name).fields, r.fields));
}
L.push("");
L.push("## Field additions on existing flows (ids kept)");
L.push("");
L.push("All additions are optional and appended to the form. No live field changed. P8 type changes got a **new** field id; the old field keeps its id, type and data and its native form column is hidden (`IsHidden`), never deleted.");
for (const [fn, adds] of Object.entries(FIELD_ADDS)) {
  const id = slugId(fn);
  const r = res.changedFlows[id];
  if (!r) { problems.push(`${fn}: no read-back`); continue; }
  L.push("");
  L.push(`### ${fn} \`${id}\``);
  L.push("");
  L.push("| Field id | Type | List / reference | Required |");
  L.push("|---|---|---|---|");
  L.push(...fieldRows(fn, ir.forms.find((x) => x.name === fn).fields, r.fields, new Set(adds.map((a) => a.id))));
  const hides = HIDES[fn];
  if (hides) {
    L.push("");
    for (const [old, by] of Object.entries(hides)) {
      const h = r.fields.find((x) => x.id === old);
      if (!h?.hidden) problems.push(`${fn}.${old} not hidden live`);
      L.push(`- Hidden (P8): \`${old}\` (${h?.type}${h?.required ? ", still required on the live field: writers send a value until it is relaxed" : ""})${by.length ? ` → replaced by ${by.map((b) => `\`${b}\``).join(", ")}` : " → retired, no replacement"}.`);
    }
  }
}
L.push("");
L.push("## Lists");
L.push("");
L.push(`New (${NEW_LISTS.length}):`);
L.push("");
L.push("| List | Id | Items |");
L.push("|---|---|---|");
for (const [n, items] of NEW_LISTS) L.push(`| ${n} | \`${res.lists[n] || "?"}\` | ${items.join(" · ")} |`);
L.push("");
L.push("Extended (append-only; live items kept in order):");
L.push("");
for (const [n, add] of Object.entries(LIST_APPENDS)) L.push(`- ${n} \`${res.lists[n] || "?"}\`: + ${add.join(" · ")}`);
L.push("");
L.push("## Not in T1.1");
L.push("- Flow renames (PG Retail Partner → Customer Account, PG Authority Matrix → Approval Rule): names and ids are kept; the UI labels them.");
L.push("- PG Principal Margin × agreement element: the element catalogue arrives with agreements (Phase 5).");
L.push("- PG Category level and delisted flag (design §9.1 lists them; the plan's T1.1 scope does not); PG Mechanic gained the three claim rules as list items only.");
L.push("- `app/src/services/kissflow/blueprint.json` and `plan-counts.json` are regenerated in the app checkout (T1.3).");
if (problems.length) { console.error(`refusing to write: ${problems.join("; ")}`); process.exit(1); }
writeFileSync(join(RUN, "CONFIG-FLOWS.md"), L.join("\n") + "\n");
console.log(`CONFIG-FLOWS.md written (${L.length} lines)`);
