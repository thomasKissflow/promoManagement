// Q4 — Geolocation field ("Store Location" on ZZ Probe Promo Line): write a lat/lng and read it back.
// The formula registry's Geolocation namespace (STATE, COUNTRY, CITY, ZIPCODE, AREA, ADDRESS, LATITUDE,
// LONGITUDE — reference/METADATA_ATTRIBUTES_model.md E8) suggests an object with those keys. Shapes, each in its
// own one-row batch, tried in order until one persists:
//   1. {latitude, longitude, address, city, country}   2. "lat,lng" string   3. {lat, lng}
// Also checks the field metadata and whether the single-item update route can change the location.
// Re-runnable (skips a shape whose row already exists). usage: node tooling/kf/probe/q4-geolocation.mjs
import { kf, Q, recorder, flowId, formRows, brief, err, sleep, getState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q4-geolocation");
const F = flowId(NAMES.lineForm);
const parent = getState().q6_low;
const summary = { shapes: [] };

const meta = await kf.call("GET", `/form/2/{acc}/${F}/fields${Q}`);
const geoField = (Array.isArray(meta.body) ? meta.body : meta.body?.Fields ?? []).find?.((x) => x.Id === "Store_Location");
ev.log("field metadata", { ...brief(meta), field: geoField ?? JSON.stringify(meta.body).slice(0, 400) });

const DXB = { lat: 25.197197, lng: 55.279783 }; // Dubai Mall (public landmark)
const shapes = [
  { key: "object latitude/longitude + address", value: { latitude: DXB.lat, longitude: DXB.lng, address: "Financial Centre Rd, Downtown Dubai", city: "Dubai", country: "United Arab Emirates" } },
  { key: "string 'lat,lng'", value: `${DXB.lat},${DXB.lng}` },
  { key: "object lat/lng", value: { lat: DXB.lat, lng: DXB.lng } },
  // run 1: objects → 500 FormError (parser crash), "lat,lng" → 400 InvalidGeolocationFormat: the server wants a
  // STRING it can parse, most likely JSON — so the last shape is the object JSON-encoded
  { key: "JSON string {latitude, longitude}", value: JSON.stringify({ latitude: DXB.lat, longitude: DXB.lng }) },
];
let list = await formRows(F);
let winner = null;
for (const [i, sh] of shapes.entries()) {
  const label = `${TEST} Q4 geo shape ${i + 1}`;
  let row = list.rows.find((r) => r.Line_Label === label);
  if (!row) {
    const w = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, [{ Line_Label: label, Promotion: { _id: parent }, SKU: "GEO", Qty: 1, Unit_Price: 1, Line_Amount: 1, Store_Location: sh.value, _is_created: true }], { retries: 0 });
    ev.log(`shape ${i + 1} (${sh.key}) create`, w.status < 300 ? { status: w.status, echo: Array.isArray(w.body) ? w.body[0]?.Store_Location : undefined } : err(w));
    await sleep(1500);
    list = await formRows(F);
    row = list.rows.find((r) => r.Line_Label === label);
  }
  const landed = row?.Store_Location != null && row.Store_Location !== "";
  ev.log(`shape ${i + 1} read-back`, { rowFound: !!row, Store_Location: row?.Store_Location ?? null, landed });
  summary.shapes.push({ shape: sh.key, rowFound: !!row, landed, readBack: row?.Store_Location ?? null });
  if (landed) { winner = { ...sh, row }; break; }
}

// update the winning row's location via the single-item update route
if (winner) {
  const moved = typeof winner.value === "string" ? "25.276987,55.296249" : { ...winner.value, latitude: 25.276987, longitude: 55.296249, lat: 25.276987, lng: 55.296249, address: "Deira City Centre" };
  const u = await kf.call("POST", `/form/2/{acc}/${F}/${winner.row._id}${Q}`, { Store_Location: typeof winner.value === "string" ? moved : Object.fromEntries(Object.keys(winner.value).map((k) => [k, moved[k]])) }, { retries: 0 });
  await sleep(1500);
  const after = (await formRows(F)).rows.find((r) => r._id === winner.row._id);
  ev.log("update location (single-item route)", { ...(u.status < 300 ? { status: u.status } : err(u)), readBack: after?.Store_Location });
  summary.update = { status: u.status, readBack: after?.Store_Location };
}
summary.winner = winner?.key ?? null;
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
