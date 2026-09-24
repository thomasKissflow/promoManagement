// Q9 — IDP connector, READ-ONLY: fetch the connector metadata and describe what the "Autofill a dataform" action
// (and its siblings) needs as inputs — field ids, types, required, and the Dropdown/Request entities that feed
// them (flow picker, field picker). Creates nothing, turns nothing on.
// usage: node tooling/kf/probe/q9-idp-metadata.mjs
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { kf, HERE, recorder, brief, rows } from "./lib.mjs";

const ev = recorder("q9-idp-metadata");
const sub = await kf.call("GET", `/connector/2/{acc}/subscription?page_size=200&page_number=1`);
const idp = rows(sub.body).find((c) => c._id === "Connector_Parse_Document" || /Intelligent Document/i.test(c.Name));
ev.log("subscription", { ...brief(sub), connectors: rows(sub.body).length, idp: idp && { id: idp._id, name: idp.Name, version: idp.VersionName, auth: idp.AuthType, builtIn: idp.IsBuiltIn, actions: idp.ActionCount, triggers: idp.TriggerCount } });
const m = await kf.call("GET", `/connector/2/{acc}/${idp._id}/metadata/${idp.VersionName}`);
const b = m.body || {};
const byKind = (k) => Object.values(b).filter((e) => e && e.Kind === k);
const pick = (e) => Object.fromEntries(Object.entries(e).filter(([k]) => !["Logo", "Connector"].includes(k)));
const auth = byKind("Authentication").map(pick);
ev.log("metadata", { ...brief(m), counts: Object.fromEntries(["Connector", "Authentication", "Request", "Field", "Action", "Dropdown"].map((k) => [k, byKind(k).length])), authentication: auth.map((a) => ({ Id: a.Id, Type: a.Type, Name: a.Name, keys: Object.keys(a) })) });

const describeField = (fid) => {
  const f = b[fid];
  if (!f) return { id: fid, missing: true };
  const dd = (f["Field::Dropdown"] || []).map((d) => b[d]).filter(Boolean);
  const reqs = dd.flatMap((d) => (d["Dropdown::Request"] || []).map((r) => b[r])).filter(Boolean);
  return {
    id: fid, name: f.Name, type: f.Type, required: f.IsRequired ?? f.Required, description: f.Description, placeholder: f.Placeholder,
    dependsOn: f.DependsOn ?? f.Dependencies, dropdown: dd.map((d) => ({ id: d.Id, type: d.Type, isDynamic: d.IsDynamic, keys: Object.keys(d).filter((k) => !k.includes("::")) })),
    requests: reqs.map((r) => ({ id: r.Id, method: r.Method, url: r.URL ?? r.Url ?? r.Path, keys: Object.keys(r).filter((k) => !k.includes("::")) })),
    otherKeys: Object.keys(f).filter((k) => !["Id", "Kind", "Name", "Type", "IsRequired", "Required", "Description", "Placeholder", "Field::Dropdown"].includes(k)),
  };
};
const actions = byKind("Action").map((a) => ({ id: a.Id, name: a.Name, type: a.Type, description: a.Description, inputs: (a["InputFields::Field"] || []).map(describeField), outputKeys: Object.keys(a).filter((k) => /Output/i.test(k)) }));
for (const a of actions) ev.log(`action ${a.name}`, a);
// full raw metadata for Phase 4/5 (connector metadata is public product config, no account secrets)
writeFileSync(join(HERE, "evidence", "q9-idp-connector-metadata.raw.json"), JSON.stringify(b, null, 1) + "\n");
ev.save({ connector: idp && `${idp._id}@${idp.VersionName}`, autofillDataform: actions.find((a) => a.name === "Autofill a dataform") });
