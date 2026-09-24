// Apply one stage of the probe IR into the app, fix step-permission back-refs, read everything back.
// usage: node tooling/kf/probe/00-apply.mjs A|B|C|D [--check]
// The automatic "add the app creator to every role" PUT is blocked here on purpose: q8 adds the API user
// to the probe role explicitly so the role-membership evidence is clean.
import { join } from "node:path";
import { applyInto, fixStepPerms } from "../apply-ir.mjs";
import { probeIR, NAMES } from "./ir.mjs";
import { kf, HERE, Q, recorder, flowId, brief } from "./lib.mjs";

const stage = process.argv[2];
if (!["A", "B", "C", "D"].includes(stage)) { console.error("usage: node tooling/kf/probe/00-apply.mjs A|B|C|D [--check]"); process.exit(2); }
const ev = recorder(`apply-${stage}`);
const ir = probeIR(stage);
const out = await applyInto(ir, { stateDir: join(HERE, "state"), allowRolePut: false, checkOnly: process.argv.includes("--check") });
if (out.validation) ev.log("validation", { errors: out.validation.errors.map((e) => `${e.code}: ${e.msg}`), warnings: out.validation.warnings.map((w) => `${w.code}: ${w.msg}`) });
if (!out.report) { ev.save({ ok: out.ok }); process.exit(out.ok ? 0 : 1); }
const rep = out.report;
ev.log("apply", { created: rep.created, published: rep.published, skipped: rep.skipped, roles: rep.roles, members: rep.members, errors: rep.errors, blocked: rep.blocked, comparisonsPatched: rep.comparisonsPatched, warnings: rep.validationWarnings });

// per-step field permissions only take effect with the Column::Permission back-refs (CAFM fix-step-perms)
for (const f of ir.forms.filter((x) => x.flowType === "Process")) {
  const id = flowId(f.name);
  ev.log(`fixStepPerms ${id}`, await fixStepPerms(id, { backupDir: join(HERE, "state", "backups") }));
}

// read back: every flow Live, drafts carry what we asked for
const FAM = { Process: "process", Form: "form" };
for (const f of ir.forms.filter((x) => x.name !== NAMES.lines)) {
  const id = flowId(f.name), fam = FAM[f.flowType];
  const g = await kf.call("GET", `/flow/2/{acc}/${fam}/${id}${Q}`);
  const d = (await kf.call("GET", `/metadata/2/{acc}/${fam}/${id}/draft`)).body;
  const fields = Object.values(d || {}).filter((e) => e && e.Kind === "Field").map((e) => `${e.Id}:${e.Type}${e.Widget ? "/" + e.Widget : ""}`);
  const acts = Object.values(d || {}).filter((e) => e && e.Kind === "Activity").map((a) => `${a.Name}(${a.NodeType}${a["Activity::Expression"]?.length ? ",cond" : ""})`);
  const backrefs = Object.values(d || {}).filter((e) => e && e.Kind === "Permission" && e.Activity).filter((p) => (d[p.Column]?.["Column::Permission"] || []).includes(p.Id)).length;
  const perms = Object.values(d || {}).filter((e) => e && e.Kind === "Permission" && e.Activity).length;
  ev.log(`readback ${id}`, { ...brief(g), name: g.body?.Name, flowStatus: g.body?.Status, fields, activities: acts, stepPermsLinked: `${backrefs}/${perms}`, modelSequenceNumber: d?.[d?.Root]?.SequenceNumber });
}
const roles = await kf.call("GET", `/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`);
ev.log("roles", { status: roles.status, roles: (Array.isArray(roles.body) ? roles.body : []).map((r) => ({ id: r._id, name: r.Name, userCount: r.UserCount })) });
ev.save({ ok: out.ok, errors: rep.errors });
process.exit(out.ok ? 0 : 1);
