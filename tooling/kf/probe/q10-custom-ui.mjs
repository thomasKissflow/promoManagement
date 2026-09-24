// Q10 — Custom UI component endpoint, READ-ONLY: list the app's Application components and read the app's
// Custom UI flag, so Phase 6 knows whether it must CREATE the first component (engine/deploy-ui.mjs create path)
// or can redeploy in place (CAFM data-model/redeploy-ui.mjs, which refuses to create). Creates nothing.
// usage: node tooling/kf/probe/q10-custom-ui.mjs
import { kf, recorder, brief, rows } from "./lib.mjs";

const ev = recorder("q10-custom-ui");
const base = `/application/2/{acc}/${kf.app}/component/custom`;
const list = await kf.call("GET", `${base}/list?page_number=1&page_size=300&Category=Application`);
const comps = rows(list.body);
ev.log("GET component/custom/list?Category=Application", { ...brief(list), count: comps.length, bodyShape: Array.isArray(list.body) ? "array" : typeof list.body === "object" ? Object.keys(list.body) : typeof list.body, items: comps.map((c) => ({ id: c._id, name: c.Name, category: c.Category, source: c.Source, status: c.Status })) });
const all = await kf.call("GET", `${base}/list?page_number=1&page_size=300`);
ev.log("GET component/custom/list (no Category filter)", { ...brief(all), count: rows(all.body).length, categories: [...new Set(rows(all.body).map((c) => c.Category))] });
const app = await kf.call("GET", `/flow/2/{acc}/application/${kf.app}`);
ev.log("app flags", { ...brief(app), Status: app.body?.Status, _is_custom_ui_enabled: app.body?._is_custom_ui_enabled ?? null, customUiKeys: app.body ? Object.keys(app.body).filter((k) => /custom|ui|component/i.test(k)) : [] });
ev.save({ applicationComponents: comps.length, customUiEnabled: app.body?._is_custom_ui_enabled ?? null, appStatus: app.body?.Status });
