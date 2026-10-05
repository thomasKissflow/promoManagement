// Shared helpers for the rebase P0.2 probes (p0-apply, p2…p10). Builds on lib.mjs (evidence recorder, procState).
// Pacing: every HTTP request of the process (ours AND the engine's) goes through a throttled fetch, at least
// 1.5 s apart (the tenant sits behind Cloudflare). A 429 is held for 60 s and re-sent, up to 5 times: a 429 was
// not processed, so the re-send cannot duplicate. Nothing here deletes anything.
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { kf, HERE, Q, rows, err, procState, sleep } from "./lib.mjs";

const GAP_MS = 1500;
let last = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (...args) => {
  for (let attempt = 0; ; attempt++) {
    const wait = last + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const res = await realFetch(...args);
    if (res.status !== 429 || attempt >= 5) return res;
    console.log(`  · 429 from the tenant: holding 60 s (attempt ${attempt + 1}/5)`);
    await sleep(60_000);
  }
};

export const STATE_DIR = join(HERE, "state-rebase");
const IDS = join(STATE_DIR, "id-map.json");
const ITEMS = join(STATE_DIR, "items.json");

/** Server flow id of a rebase probe flow (from the apply id-map; falls back to slug_A00). */
export function rid(name) {
  const gen = `${name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "")}_A00`;
  if (existsSync(IDS)) { const m = JSON.parse(readFileSync(IDS, "utf8")).genToServer || {}; if (m[gen]) return m[gen]; }
  return gen;
}
export function items() { return existsSync(ITEMS) ? JSON.parse(readFileSync(ITEMS, "utf8")) : {}; }
export function saveItem(key, val) { mkdirSync(STATE_DIR, { recursive: true }); const s = { ...items(), [key]: val }; writeFileSync(ITEMS, JSON.stringify(s, null, 1) + "\n"); return s; }

export const ME = { _id: "UsATUIj4RC2p", Name: "Thomas", Kind: "User" }; // the API key's user (Phase 3 Q8 evidence)
export const out = (r) => (r.status < 300 ? { status: r.status } : err(r));
export const snap = (s) => ({ view: s.view, status: s.status, step: s.step, contexts: (s.contexts || []).map((c) => `${c.step} → [${c.assigned.join(", ")}]`) });

/** Create a process item at the StartEvent (no retry on writes beyond the throttle's 429 handling). */
export async function create(P, body) {
  const r = await kf.call("POST", `/process/2/{acc}/${P}${Q}`, body, { retries: 0 });
  return { r, id: r.body?._id, aiid: r.body?._activity_instance_id };
}
/** The assignee's update route (also the Start-step update of a draft). */
export const update = (P, id, aiid, body) => kf.call("POST", `/process/2/{acc}/${P}/${id}/${aiid}${Q}`, body, { retries: 0 });
export const submit = (P, id, aiid) => kf.call("POST", `/process/2/{acc}/${P}/${id}/${aiid}/submit${Q}`, {}, { retries: 0 });
export const reject = (P, id, aiid, note) => kf.call("POST", `/process/2/{acc}/${P}/${id}/${aiid}/reject${Q}`, { Note: note }, { retries: 0 });

/** Read the item: state from the caller's views plus the admin read (fields), never a write. */
export async function read(P, id, aiid) {
  const s = await procState(P, id, aiid);
  return s;
}
/** Is the item in the caller's in-progress inbox (myitems/inprogress)? */
export async function inInbox(P, id) {
  const l = await kf.call("POST", `/process/2/{acc}/${P}/myitems/inprogress?apply_preference=false&page_number=1&page_size=200&_application_id=${kf.app}`, {});
  return rows(l.body).some((x) => x._id === id);
}
export { kf, Q, rows, err, sleep };
