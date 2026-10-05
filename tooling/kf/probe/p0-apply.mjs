// Rebase P0.2: create the "ZZ Rebase …" probe flows (rebase-ir.mjs) with the engine (apply-ir.mjs: reuse app,
// page/nav/app-publish guard, comparison fix), then add what the engine cannot author (workflow-ext.mjs: Field
// assignees, goto, step SLA, Reject per step), publish, and read every flow back. PG flows are not in this IR and
// are never touched. The automatic "add the app creator to every role" PUT is blocked, so "ZZ Rebase Empty Role"
// stays without members (its emptiness is what makes the P3 Field + AppRole evidence clean).
// usage: node tooling/kf/probe/p0-apply.mjs [--check] [--ext-only]
import { join } from "node:path";
import { applyInto } from "../apply-ir.mjs";
import { patchProcess } from "../workflow-ext.mjs";
import { rebaseIR, EXT, R, ROLE, EMPTY } from "./rebase-ir.mjs";
import { recorder, brief } from "./lib.mjs";
import { kf, Q, STATE_DIR, rid } from "./rebase-lib.mjs";

const ev = recorder("rebase-p0-apply");
const ir = rebaseIR();
const check = process.argv.includes("--check");
if (!process.argv.includes("--ext-only")) {
  const res = await applyInto(ir, { stateDir: STATE_DIR, allowRolePut: false, checkOnly: check });
  if (res.validation) ev.log("validation", { errors: res.validation.errors.map((e) => `${e.code}: ${e.msg}`), warnings: res.validation.warnings.map((w) => `${w.code}: ${w.msg}`) });
  if (!res.report) { ev.save({ ok: res.ok, check }); process.exit(res.ok ? 0 : 1); }
  const rep = res.report;
  ev.log("engine apply", { created: rep.created, published: rep.published, roles: rep.roles, errors: rep.errors, blocked: rep.blocked, comparisonsPatched: rep.comparisonsPatched });
  if (rep.errors?.length) ev.log("engine apply had errors; continuing to the extension pass for the flows that exist");
}

// role ids (for any {role} assignee spec) and membership evidence
const roles = await kf.call("GET", `/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`);
const roleList = (Array.isArray(roles.body) ? roles.body : []).filter((r) => [ROLE, EMPTY].includes(r.Name));
const roleIds = Object.fromEntries(roleList.map((r) => [r.Name, r._id]));
ev.log("roles", { roles: roleList.map((r) => ({ id: r._id, name: r.Name, userCount: r.UserCount })) });

for (const [name, ext] of Object.entries(EXT)) {
  const id = rid(name);
  const res = await patchProcess(id, { ...ext, roleIds }, { publish: true, backupDir: join(STATE_DIR, "backups") });
  ev.log(`extension pass ${id}`, res);
}

// read back: flow status, activities with their resources / conditions / goto / SLA, buttons, lists
for (const f of ir.forms) {
  const fam = f.flowType === "Process" ? "process" : "form";
  const id = rid(f.name);
  const g = await kf.call("GET", `/flow/2/{acc}/${fam}/${id}${Q}`);
  const d = (await kf.call("GET", `/metadata/2/{acc}/${fam}/${id}/draft`)).body || {};
  const fields = Object.values(d).filter((e) => e && e.Kind === "Field").map((e) => `${e.Id}:${e.Type}${e.ReferredList ? `→${e.ReferredList}` : ""}${e["Field::QueryDefinition"] ? `→${d[e["Field::QueryDefinition"][0]]?.LHSModel}` : ""}`);
  const acts = Object.values(d).filter((e) => e && e.Kind === "Activity").map((a) => ({
    name: a.Name, node: a.NodeType,
    assignees: (a["Activity::Resource"] || []).map((r) => d[r] && `${d[r].ValueType}:${d[r].ValueType === "Field" ? d[r].Field : d[r].DisplayValue}`),
    condition: a["Activity::Expression"]?.length ? d[a["Activity::Expression"][0]]?.ExpressionStr : undefined,
    goto: a.Goto ? d[a.Goto]?.Name : undefined,
    sla: a["ActivityDefaultSLA::SLA"]?.length ? d[d[a["ActivityDefaultSLA::SLA"][0]]?.["SLA::Expression"]?.[0]]?.ExpressionStr : undefined,
  }));
  const row = d[d.Root]?.["Button::Row"]?.[0] ? d[d[d.Root]["Button::Row"][0]] : null;
  const buttons = [...(row?.["Row::Column"] || []), ...(row?.["Initiator::Column"] || [])].map((c) => ({ button: d[c]?.Name, hiddenAt: (d[c]?.["Column::Permission"] || []).map((p) => d[p]).filter((p) => p?.Permission === "Hidden").map((p) => d[p.Activity]?.Name) }));
  ev.log(`readback ${id}`, { ...brief(g), name: g.body?.Name, flowStatus: g.body?.Status, fields, activities: fam === "process" ? acts : undefined, buttons: fam === "process" ? buttons : undefined });
}
ev.save({ flows: ir.forms.map((f) => rid(f.name)), roles: roleIds });
