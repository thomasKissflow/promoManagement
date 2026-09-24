// Q6b — Do ">" and ">=" work inside FIELD formulas once the comparison node carries its operand Category?
// (stage D: Big Line GT = IF(Line_Amount > 100, 1, 0), Big Line GE = IF(Line_Amount >= 100, 1, 0), both re-homed
// by apply-ir's comparison fix). CAFM (same tenant, engine as emitted) saw every ">"/">="/"<=" formula return null.
// Existing Q2 rows (50, 40, 100, 500) are re-saved (batch update, same amount) so formulas recompute; one new row
// (150) checks create-time evaluation. usage: node tooling/kf/probe/q6b-formula-comparisons.mjs
import { kf, Q, recorder, flowId, formRows, err, sleep, getState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q6b-formula-comparisons");
const F = flowId(NAMES.lineForm);
const parent = getState().q6_low;
let list = await formRows(F);
const q2 = list.rows.filter((r) => /^\[TEST\] Q2 /.test(r.Line_Label));
const touch = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, q2.map((r) => ({ _id: r._id, Line_Amount: r.Line_Amount })), { retries: 0 });
ev.log(`re-save ${q2.length} existing rows`, touch.status < 300 ? { status: touch.status } : err(touch));
const label = `${TEST} Q6b amount 150`;
if (!list.rows.some((r) => r.Line_Label === label)) {
  const c = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, [{ Line_Label: label, Promotion: { _id: parent }, SKU: "GT", Qty: 1, Unit_Price: 150, Line_Amount: 150, _is_created: true }], { retries: 0 });
  ev.log("create row 150", c.status < 300 ? { status: c.status, echo: Array.isArray(c.body) ? { GT: c.body[0]?.Big_Line_GT, GE: c.body[0]?.Big_Line_GE } : undefined } : err(c));
}
await sleep(2000);
list = await formRows(F);
const want = (a) => ({ GT: a > 100 ? 1 : 0, GE: a >= 100 ? 1 : 0 });
const results = list.rows.filter((r) => /^\[TEST\] Q(2|6b) /.test(r.Line_Label)).map((r) => ({ label: r.Line_Label, amount: r.Line_Amount, GT: r.Big_Line_GT ?? null, GE: r.Big_Line_GE ?? null, ok: r.Big_Line_GT === want(r.Line_Amount).GT && r.Big_Line_GE === want(r.Line_Amount).GE }));
for (const r of results) ev.log(`${r.ok ? "✓" : "✗"} ${r.label}`, r);
ev.save({ rows: results.length, pass: results.filter((r) => r.ok).length, results });
