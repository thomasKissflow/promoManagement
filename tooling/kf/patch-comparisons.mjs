// Re-home infix comparison nodes (> < >= <= !=) from Category "Boolean" to their OPERAND category.
// Why: the engine stamps every comparison node Category:"Boolean". Kissflow resolves an infix symbol to an
// engine function (">"→GTOPER, "="→EQOPER …) and dispatches it inside the node's Category; EQOPER exists in
// the Boolean namespace, GTOPER apparently does not → submit fails with 400 FormulaExecutionException
// 01088 "Function is not implemented" for a step condition like "Amount > 50000" (Phase 3 probe Q6), and a
// field formula silently evaluates to null (CAFM). "=" is left alone (it works as emitted).
// usage (library): import { fixComparisonCategory } from "./patch-comparisons.mjs"  → mutates a draft blob, returns count
// usage (CLI):     node tooling/kf/patch-comparisons.mjs <form|process|case> <flowId> [--dry-run]
import { fileURLToPath } from "node:url";
import { client } from "./client.mjs";

const OPERAND_CATEGORY = { Number: "Number", Currency: "Currency", Date: "Date", DateTime: "DateTime", String: "String" };
const FIELD_DATATYPE = { Number: "Number", Currency: "Currency", Date: "Date", DateTime: "DateTime", Text: "String", Textarea: "String", Email: "String", Select: "String" };

export function fixComparisonCategory(blob) {
  let changed = 0;
  for (const n of Object.values(blob)) {
    if (!n || n.Kind !== "Node" || n.Type !== "Function" || n.Syntax !== "Infix") continue;
    if (!/^(>|<|>=|<=|!=)$/.test(n.Value) || n.Category !== "Boolean") continue;
    // operand type: a Field child's field Type, else a child's DataType
    const kids = (n["Node::Node"] || []).map((id) => blob[id]).filter(Boolean);
    const fieldKid = kids.find((k) => k.Type === "Field" && blob[k.Field]);
    const dt = fieldKid ? FIELD_DATATYPE[blob[fieldKid.Field].Type] : kids.map((k) => k.DataType).find((d) => OPERAND_CATEGORY[d]);
    const cat = OPERAND_CATEGORY[dt];
    if (!cat) continue;
    n.Category = cat;
    changed++;
  }
  return changed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [type, id] = process.argv.slice(2);
  if (!type || !id) { console.error("usage: node tooling/kf/patch-comparisons.mjs <form|process|case> <flowId> [--dry-run]"); process.exit(2); }
  const kf = client();
  const d = (await kf.call("GET", `/metadata/2/{acc}/${type}/${id}/draft`)).body;
  const n = fixComparisonCategory(d);
  console.log(`${id}: ${n} comparison node(s) re-homed`);
  if (!n || process.argv.includes("--dry-run")) process.exit(0);
  const put = await kf.call("PUT", `/metadata/2/{acc}/${type}/${id}/draft`, d, { retries: 0 });
  const pub = put.status < 300 ? await kf.call("POST", `/metadata/2/{acc}/${type}/${id}/publish`, {}, { retries: 0 }) : { status: null };
  console.log(JSON.stringify({ put: put.status, publish: pub.status, ...(put.status >= 300 ? { error: put.body } : pub.status >= 300 ? { error: pub.body } : {}) }).slice(0, 400));
}
