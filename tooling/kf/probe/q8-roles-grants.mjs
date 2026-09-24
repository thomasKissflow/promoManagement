// Q8 — Grants + role members: add the API user to "ZZ Probe Role" via PUT /app_role Users[], verify UserCount
// with the per-role GET (and compare with the list GET), grant the role on every probe flow via member/batch
// (sequential, 423-retry), read the members back. Additive and idempotent; never removes anyone.
// usage: node tooling/kf/probe/q8-roles-grants.mjs [--flows-only]
import { kf, Q, recorder, flowId, brief, err, sleep, getState, rows } from "./lib.mjs";
import { ROLE, NAMES } from "./ir.mjs";

const ev = recorder(process.argv.includes("--flows-only") ? "q8-roles-grants-flows" : "q8-roles-grants");
const summary = {};
const api = getState().apiUser;
if (!api?._id) { console.error("no apiUser in state: run q3-sequence.mjs first (it records _created_by)"); process.exit(1); }

const list = await kf.call("GET", `/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`);
const role = rows(list.body).find((r) => r.Name === ROLE);
if (!role) { console.error(`role ${ROLE} not found`); process.exit(1); }
summary.roleId = role._id;
const getRole = async () => (await kf.call("GET", `/app_role/2/{acc}/${role._id}${Q}`)).body;
const memberIds = (b) => (b?.Members ?? b?.Users ?? []).map((m) => m._id);

if (!process.argv.includes("--flows-only")) {
  let before = await getRole();
  ev.log("role before (per-role GET)", { id: role._id, UserCount: before?.UserCount, members: memberIds(before), listUserCount: role.UserCount });
  let landed = memberIds(before).includes(api._id), attempts = 0;
  while (!landed && attempts < 3) {
    attempts++;
    const put = await kf.call("PUT", `/app_role/2/{acc}/${role._id}${Q}`, { Name: ROLE, _application_id: kf.app, Users: [{ _id: api._id, Name: api.Name, Kind: "User" }] }, { retries: 0 });
    ev.log(`PUT Users[] attempt ${attempts}`, put.status < 300 ? { status: put.status, body: typeof put.body === "object" ? Object.keys(put.body).slice(0, 12) : put.body } : err(put));
    await sleep(1200);
    const after = await getRole();
    landed = memberIds(after).includes(api._id);
    ev.log(`verify attempt ${attempts} (per-role GET)`, { UserCount: after?.UserCount, members: memberIds(after), landed });
  }
  const listAfter = rows((await kf.call("GET", `/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`)).body).find((r) => r._id === role._id);
  const finalRole = await getRole();
  ev.log("role after", { perRoleUserCount: finalRole?.UserCount, perRoleMembers: (finalRole?.Members ?? []).map((m) => ({ _id: m._id, Name: m.Name, Kind: m.Kind })), listUserCount: listAfter?.UserCount, listHasUsersField: listAfter ? Object.keys(listAfter).filter((k) => /user|member/i.test(k)) : [] });
  summary.membership = { landed, attempts, perRoleUserCount: finalRole?.UserCount, listUserCount: listAfter?.UserCount };
}

// grants: sequential member/batch per flow (Process → InitiateItems, Form → Delete, Case → [] ), then read back
const flows = [
  { name: NAMES.promo, family: "process", Role: "Member", Permission: ["InitiateItems"] },
  { name: NAMES.seqProc, family: "process", Role: "Member", Permission: ["InitiateItems"] },
  { name: NAMES.seqForm, family: "form", Role: "Member", Permission: ["Delete"] },
  { name: NAMES.lineForm, family: "form", Role: "Member", Permission: ["Delete"] },
  { name: NAMES.board, family: "case", Role: "Member", Permission: [] },
];
summary.grants = [];
for (const f of flows) {
  const id = flowId(f.name);
  const exists = await kf.call("GET", `/flow/2/{acc}/${f.family}/${id}${Q}`);
  if (exists.status >= 300) { ev.log(`skip ${id} (not built yet)`, brief(exists)); continue; }
  let g;
  for (let i = 0; i < 5; i++) {
    g = await kf.call("POST", `/flow/2/{acc}/${f.family}/${id}/member/batch${Q}`, [{ _id: role._id, Name: ROLE, _application_id: kf.app, Role: f.Role, Permission: f.Permission, Kind: "AppRole" }], { retries: 0 });
    if (g.status !== 423) break;
    await sleep(1500 * (i + 1));
  }
  await sleep(400);
  const m = await kf.call("GET", `/flow/2/{acc}/${f.family}/${id}/member${Q}&page_size=200&page_number=1`);
  const mine = rows(m.body).find((x) => x._id === role._id);
  const row = { flow: id, grant: g.status < 300 ? g.status : err(g), readback: mine ? { Role: mine.Role, Permission: mine.Permission, Kind: mine.Kind } : null, allMembers: rows(m.body).map((x) => `${x.Name}:${x.Role}:${JSON.stringify(x.Permission ?? [])}`) };
  ev.log(`grant ${id}`, row);
  summary.grants.push({ flow: id, ok: g.status < 300 && !!mine && mine.Role === f.Role, role: mine?.Role, permission: mine?.Permission });
}
ev.save(summary);
console.log(JSON.stringify(summary));
