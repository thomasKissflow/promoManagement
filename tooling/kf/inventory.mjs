// READ-ONLY inventory of the target Kissflow app. Prints a compact summary; writes nothing to Kissflow.
// usage: node tooling/kf/inventory.mjs > research/12-kissflow-app-inventory.json
import { client } from "./client.mjs";

const kf = client();
const out = { app: kf.app, at: new Date().toISOString() };

const brief = (r) => ({ status: r.status, ...(r.status >= 300 ? { error: typeof r.body === "object" ? r.body.type ?? r.body.en_message ?? r.body : String(r.body).slice(0, 200) } : {}) });
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);

const appInfo = await kf.call("GET", `/flow/2/{acc}/application/{app}`);
out.appInfo = { ...brief(appInfo), name: appInfo.body?.Name, status: appInfo.body?.Status, description: appInfo.body?.Description };

out.flows = {};
for (const t of ["form", "process", "case", "list"]) {
  const r = await kf.call("GET", `/flow/2/{acc}/${t}/?_application_id={app}&page_number=1&page_size=300`);
  out.flows[t] = { ...brief(r), items: rows(r.body).filter((f) => f._application_id === undefined || f._application_id === kf.app).map((f) => ({ id: f._id, name: f.Name, status: f.Status })) };
}

const roles = await kf.call("GET", `/app_role/2/{acc}/list?_application_id={app}&page_number=1&page_size=200`);
out.roles = { ...brief(roles), items: rows(roles.body).map((r) => ({ id: r._id, name: r.Name })) };

const subs = await kf.call("GET", `/connector/2/{acc}/subscription?page_size=200&page_number=1`);
out.connectors = { ...brief(subs), items: rows(subs.body).map((c) => ({ id: c._id, name: c.Name, version: c.VersionName })) };

const ui = await kf.call("GET", `/application/2/{acc}/{app}/component/custom/list?page_number=1&page_size=50&Category=Application`);
out.customUi = { ...brief(ui), items: rows(ui.body).map((c) => ({ id: c._id, name: c.Name, source: c.Source })) };

console.log(JSON.stringify(out, null, 2));
