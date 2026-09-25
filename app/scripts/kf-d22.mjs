#!/usr/bin/env node
// D22: the 5 step-Mandatory routing helpers become Editable, live, so REST (seeding, the Custom UI) can write them.
//   PG Promotion    Build            Authority_Required, Required_Authority_Level
//   PG Plan Change  Change Request   Authority_Required, Required_Authority_Level
//   PG Claim        Validation       Write_off_Amount
// For each process: GET the metadata draft, find the Permission entities of that step whose Column holds one of the
// fields, change "Mandatory" to "Editable" (nothing else), PUT the draft back, publish, and read the draft again.
// No entity is added or removed, so the C3 back-refs and the comparison fix already live are kept as they are.
//
//   node scripts/kf-d22.mjs            DRY RUN (default): read-only; lists the 5 entities it would change
//   node scripts/kf-d22.mjs --apply    change, publish, read back
//
// ASSUMPTION: the entity shapes are those of the backend's apply tooling and the probe backups (Activity::Permission
// → Permission {Column, Permission} → Column::Field); the dry run must show exactly 5 entities before --apply.
// Afterwards set the same 5 to Editable in the backend IR (runs/promotion-governance/app-spec.json and
// slices/workflow.json) so the next apply compares clean, and regenerate the app's copy: npm run kf:blueprint.
const TARGETS = [
  { flow: "PG_Promotion_A00", step: "Build", fields: ["Authority_Required", "Required_Authority_Level"] },
  { flow: "PG_Plan_Change_A00", step: "Change Request", fields: ["Authority_Required", "Required_Authority_Level"] },
  { flow: "PG_Claim_A00", step: "Validation", fields: ["Write_off_Amount"] }
];
const APPLY = process.argv.includes("--apply");
const { client } = await import("../../tooling/kf/client.mjs");
const kf = client();
if (kf.app !== "Promotion_Management_POC_A00") throw new Error(`.env KF_APP_ID is ${kf.app}; refusing`);
const brief = (r) => `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`;

function mandatoryPerms(draft, t) {
  const acts = Object.values(draft).filter((e) => e && e.Kind === "Activity" && e.Name === t.step);
  if (acts.length !== 1) throw new Error(`${t.flow}: ${acts.length} activities named "${t.step}"`);
  const out = [];
  for (const pid of acts[0]["Activity::Permission"] ?? []) {
    const p = draft[pid];
    const fields = draft[p?.Column]?.["Column::Field"] ?? [];
    const hit = fields.find((f) => t.fields.includes(f));
    if (hit !== undefined) out.push({ id: pid, field: hit, permission: p.Permission });
  }
  return out;
}

let failed = false;
for (const t of TARGETS) {
  const got = await kf.call("GET", `/metadata/2/{acc}/process/${t.flow}/draft`);
  if (got.status >= 300) throw new Error(`${t.flow}: reading the draft failed: ${brief(got)}`);
  const draft = got.body;
  const perms = mandatoryPerms(draft, t);
  for (const p of perms) console.log(`${t.flow} · ${t.step} · ${p.field}: ${p.permission} (${p.id})`);
  const todo = perms.filter((p) => p.permission === "Mandatory");
  if (perms.length !== t.fields.length) {
    console.error(`  expected ${t.fields.length} permission entities, found ${perms.length}: not touching ${t.flow}`);
    failed = true;
    continue;
  }
  if (todo.length === 0) {
    console.log("  already Editable");
    continue;
  }
  if (!APPLY) continue;
  for (const p of todo) draft[p.id].Permission = "Editable";
  const put = await kf.call("PUT", `/metadata/2/{acc}/process/${t.flow}/draft`, draft);
  if (put.status >= 300) throw new Error(`${t.flow}: saving the draft failed: ${brief(put)}`);
  const pub = await kf.call("POST", `/metadata/2/{acc}/process/${t.flow}/publish`, {});
  if (pub.status >= 300) throw new Error(`${t.flow}: publish failed: ${brief(pub)}`);
  const back = await kf.call("GET", `/metadata/2/{acc}/process/${t.flow}/draft`);
  const after = mandatoryPerms(back.body, t);
  const ok = after.every((p) => p.permission === "Editable");
  console.log(`  published ${pub.status}; read back: ${after.map((p) => `${p.field}=${p.permission}`).join(", ")}${ok ? "" : "  ← NOT Editable"}`);
  failed ||= !ok;
}
console.log(APPLY ? "" : "\nDRY RUN: nothing changed. Apply with: node scripts/kf-d22.mjs --apply");
process.exitCode = failed ? 1 : 0;
