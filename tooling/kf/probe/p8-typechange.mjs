// P8 — field type-change desk check (design-v2 §7). NO Kissflow calls: it reads the backend blueprint
// (runs/promotion-governance/app-spec.json) and the design's §2 field tables, and lists every field the design
// re-types on an existing flow. A type cannot change in place on a published Kissflow field, so each hit gets a
// new field id; the old field is hidden at every step, never deleted, and the reseed fills the new one.
// The design is gitignored; its path is passed in (or DESIGN_V2). Evidence holds only our own flow/field names
// and parsed types, never the design's reference-source column.
// usage: node tooling/kf/probe/p8-typechange.mjs <design-v2.md>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const designPath = process.argv[2] || process.env.DESIGN_V2;
if (!designPath) { console.error("usage: node tooling/kf/probe/p8-typechange.mjs <design-v2.md>"); process.exit(2); }
const ir = JSON.parse(readFileSync(join(ROOT, "runs", "promotion-governance", "app-spec.json"), "utf8"));
const md = readFileSync(designPath, "utf8");

// design flow name → the existing PG flow it reshapes (id kept), from design §2.1 MODIFY / KEEP rows
const RENAMED = { "PG Trade Activity": "PG Promotion", "PG Activity Line": "PG Promotion Line", "PG Change Request": "PG Plan Change", "PG Deduction": "PG Claim", "PG Posting Set": "PG Settlement", "PG Customer Account": "PG Retail Partner", "PG Approval Rule": "PG Authority Matrix" };
const byName = Object.fromEntries(ir.forms.map((f) => [f.name, f]));
const fid = (f) => f.id || f.name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const TYPE_WORDS = [["MultiUser", /\bmulti-?user\b/i], ["Multiselect", /\bmulti-?select\b/i], ["User", /^user\b/i], ["Reference", /^reference\b/i], ["Select", /^select\b/i], ["Number", /^(number|percent)\b/i], ["Boolean", /^boolean\b/i], ["Date", /^date\b/i], ["DateTime", /^datetime\b/i], ["Textarea", /^(textarea|long text)\b/i], ["Text", /^text\b/i]];
const typeOf = (rules) => { const r = String(rules).trim(); for (const [t, re] of TYPE_WORDS) if (re.test(r)) return t; return null; };

// walk §2.2–§2.10: track the current flow from "### 2.x PG …" headings and "**PG …**" paragraph leads
const start = md.indexOf("### 2.2"), end = md.indexOf("### 2.11");
let flow = null;
const rows = [];
for (const line of md.slice(start, end).split("\n")) {
  const h = /^###\s+2\.\d+\s+(PG [A-Za-z -]+?)(:|\s*\(|$)/.exec(line);
  if (h) { flow = h[1].trim(); continue; }
  const b = /^\*\*(PG [A-Za-z -]+?)\*\*/.exec(line);
  if (b) { flow = b[1].trim(); continue; }
  const m = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/.exec(line);
  if (!m || /^(Field|Code|Mode)$/i.test(m[1].trim()) || /^[-\s:]+$/.test(m[1])) continue;
  for (const name of m[1].split(/,|\//).map((s) => s.trim().replace(/\s+/g, "_")).filter((s) => /^[A-Za-z][A-Za-z0-9_]*$/.test(s)))
    rows.push({ flow, field: name, designType: typeOf(m[2]), existingNote: /existing/i.test(m[2]) });
}

const hits = [], newFields = [], unresolved = [];
for (const r of rows) {
  const existing = byName[RENAMED[r.flow] || r.flow];
  if (!existing) { unresolved.push(`${r.flow}.${r.field}`); continue; }
  const cur = (existing.fields || []).find((f) => fid(f) === r.field);
  if (!cur) { newFields.push(`${existing.name}.${r.field}${r.designType ? `:${r.designType}` : ""}`); continue; }
  if (r.designType && r.designType !== cur.type) hits.push({ flow: existing.name, designFlow: r.flow, field: r.field, from: cur.type, to: r.designType, source: "design §2 table" });
}
// the four candidates design §7 names (some are §3 changes, not §2 rows): checked directly against the blueprint
const field = (flowName, id) => (byName[flowName]?.fields || []).find((f) => fid(f) === id);
const named = [
  { flow: "PG Retail Partner", field: "Retail_Group", design: "Customer_Group (Select) on PG Customer Account", change: "Text → Select" },
  { flow: "PG Authority Matrix", field: "Mechanic", design: "reference target becomes PG Activity Type on PG Approval Rule", change: "Reference → Reference (new target)" },
  { flow: "PG Authority Matrix", field: "Required_Authority_Level", design: "replaced by L1_Mode … L4_Mode (Select each)", change: "Select → four new Select fields" },
  { flow: "PG Person", field: "Authority_Level", design: "retired: positions live in PG Approver Directory", change: "hidden, no replacement on Person" },
].map((c) => ({ ...c, blueprint: field(c.flow, c.field) ? `${field(c.flow, c.field).type}${field(c.flow, c.field).ref ? `→${field(c.flow, c.field).ref}` : ""}${field(c.flow, c.field).referredList ? `→${field(c.flow, c.field).referredList}` : ""}` : "absent" }));

const out = { probe: "rebase-p8-typechange", ranAt: new Date().toISOString(), kissflowCalls: 0, blueprintFlows: ir.forms.length, designRowsParsed: rows.length, typeChangesFromTables: hits, namedCandidates: named, newFieldsOnExistingFlows: newFields.length, newFieldsSample: newFields.slice(0, 40), unresolvedFlows: [...new Set(unresolved.map((u) => u.split(".")[0]))] };
mkdirSync(join(HERE, "evidence"), { recursive: true });
writeFileSync(join(HERE, "evidence", "rebase-p8-typechange.json"), JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify({ ...out, newFieldsSample: undefined }, null, 1));
