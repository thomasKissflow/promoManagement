#!/usr/bin/env node
// Regenerates src/services/kissflow/blueprint.json from the Kissflow blueprint IR (the backend worktree's
// runs/promotion-governance/app-spec.json, read only). The write side of the Kissflow services needs three facts the
// IR holds: each field's type and section, each process step's section permissions (with the per-field overrides such
// as the D22 routing helpers), the board's statuses, the trade-activity graph's stage codes, conditions, field assignees, send-back targets, hidden
// buttons and GotoTask loops (rebase T2.1), and the items of every list a Select or Multiselect field takes
// (Kissflow silently clears an off-list value, probe P9, so the writer checks values against them before sending).
// Nothing else of the IR is bundled.
//
//   node scripts/kf-blueprint.mjs [path/to/app-spec.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.resolve(process.argv[2] ?? path.join(APP, "..", "..", "Promotion Management-backend", "runs", "promotion-governance", "app-spec.json"));
const ir = JSON.parse(readFileSync(src, "utf8"));

const out = { source: "runs/promotion-governance/app-spec.json (backend worktree, blueprint v1.1 + rebase T1.1 + T2.1)", flows: {}, lists: {} };
const listItems = new Map((ir.lists ?? []).map((l) => [l.name, l.items]));
for (const f of ir.forms) {
  const byName = new Map(f.fields.map((x) => [x.name, x.id]));
  const flow = { family: f.flowType === "Process" ? "process" : f.flowType === "Case" ? "case" : "form", fields: Object.fromEntries(f.fields.map((x) => [x.id, x.referredList && listItems.has(x.referredList) ? [x.type, x.section ?? null, x.referredList] : [x.type, x.section ?? null]])) };
  for (const x of f.fields) if (x.referredList && listItems.has(x.referredList)) out.lists[x.referredList] = listItems.get(x.referredList);
  const step = (s) => {
    const perms = {}, fieldPerms = {};
    for (const [k, v] of Object.entries(s.field_permissions ?? {})) {
      if (byName.has(k) && !f.fields.some((x) => x.section === k)) fieldPerms[byName.get(k)] = v;
      else perms[k] = v;
    }
    const cond = /^\s*([A-Za-z_]+)\s*(=|>|<|>=|<=)\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s.condition ?? "");
    // The trade-activity graph (rebase T2.1) adds the stage code, the raw condition (AND / OR / NOT / ISBLANK / HAS,
    // evaluated by blueprint.ts), field assignees, the send-back targets and the hidden buttons (Reject is shown only
    // where reject_visible says so; Withdraw is hidden where withdraw_hidden says so).
    const graph = s.stage_code !== undefined;
    return {
      name: s.name, ...(s.actor ? { actor: s.actor } : {}), perms, ...(Object.keys(fieldPerms).length ? { fieldPerms } : {}), ...(cond ? { when: [cond[1], cond[2], Number(cond[3])] } : {}),
      ...(graph ? { code: s.stage_code } : {}), ...(graph && s.condition && !cond ? { cond: s.condition } : {}), ...(s.assignee_fields ? { assignees: s.assignee_fields } : {}),
      ...(s.send_back_to !== undefined && s.send_back_to !== "default" ? { sendBack: s.send_back_to === "Hidden" ? [] : s.send_back_to } : {}),
      ...(graph ? { buttons: { reject: s.reject_visible === true, withdraw: s.withdraw_hidden !== true } } : {})
    };
  };
  if (f.workflow?.steps)
    flow.steps = f.workflow.steps.map((s) => (s.branches ? { name: s.name, parallel: s.branches.map((b) => (b.steps ?? [b]).map(step)) } : step(s)));
  if (f.workflow?.gotos?.length) flow.gotos = f.workflow.gotos.map((g) => ({ name: g.name, after: g.after, target: g.target, cond: g.condition }));
  if (f.statuses) flow.statuses = f.statuses.map((s) => s.name);
  out.flows[f.name] = flow;
}
const file = path.join(APP, "src", "services", "kissflow", "blueprint.json");
writeFileSync(file, JSON.stringify(out) + "\n");
console.log(`wrote ${path.relative(APP, file)}: ${Object.keys(out.flows).length} flows, ${Object.keys(out.lists).length} lists from ${src}`);
