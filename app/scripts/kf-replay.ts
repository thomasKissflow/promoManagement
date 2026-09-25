// Offline replay for kf:check --replay: turns the seeding payloads (backend worktree, runs/promotion-governance/seed/
// payloads/*.json) into the rows Kissflow will hold once seeding completes, so the inverse mapping can be proven against
// the full seed without a network. A process item gets its create fields plus every step write on its walk, and the
// step and status the walk leaves it at; a board card gets its final status. Nothing here is bundled into the app.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { KfRow } from "../src/services/kissflow/transport";

interface PayloadRow {
  seedId: string;
  fields?: Record<string, unknown>;
  create?: Record<string, unknown>;
  steps?: Array<{ step: string; action?: string; write?: Record<string, unknown> }>;
  start?: { step: string; action: string };
  target?: { step: string; action: string };
  targetStatus?: string;
}
interface Payload {
  flow: string;
  flowId: string;
  family: "form" | "process" | "case";
  rows: PayloadRow[];
}

export function replayRows(payloadDir: string): Record<string, KfRow[]> {
  const files = readdirSync(payloadDir).filter((f) => f.endsWith(".json")).sort();
  const payloads = files.map((f) => JSON.parse(readFileSync(path.join(payloadDir, f), "utf8")) as Payload);
  // Synthetic item ids, and the first row of each (flow, seed id) as the reference target.
  const target = new Map<string, string>();
  payloads.forEach((p) => p.rows.forEach((r, i) => {
    const id = `${p.flowId}~${i}`;
    const seedId = r.seedId.replace(/#\d+$/, "");
    if (!target.has(`${p.flow}|${seedId}`)) target.set(`${p.flow}|${seedId}`, id);
    if (!target.has(`${p.flow}|${r.seedId}`)) target.set(`${p.flow}|${r.seedId}`, id);
  }));
  const resolve = (v: unknown): unknown => {
    if (v !== null && typeof v === "object" && "$ref" in v) {
      const r = (v as { $ref: { flow: string; seedId: string } }).$ref;
      const id = target.get(`${r.flow}|${r.seedId}`);
      return id === undefined ? undefined : { _id: id, Name: `${r.flow} from replay` };
    }
    if (v !== null && typeof v === "object" && "$kfId" in v) {
      const r = (v as { $kfId: { flow: string; seedId: string } }).$kfId;
      return target.get(`${r.flow}|${r.seedId}`);
    }
    return v;
  };
  const fieldsOf = (x: Record<string, unknown> | undefined) => Object.fromEntries(Object.entries(x ?? {}).map(([k, v]) => [k, resolve(v)]).filter(([, v]) => v !== undefined));

  const out: Record<string, KfRow[]> = {};
  for (const p of payloads) {
    out[p.flowId] = p.rows.map((r, i) => {
      const _id = `${p.flowId}~${i}`;
      if (p.family === "form") return { _id, ...fieldsOf(r.fields) };
      if (p.family === "case") return { _id, ...fieldsOf(r.create), _status_name: r.targetStatus ?? "Raised" };
      const row: KfRow = { _id, ...fieldsOf(r.create), _activity_instance_id: `${_id}-a` };
      for (const s of r.steps ?? []) Object.assign(row, fieldsOf(s.write));
      const t = r.target;
      const neverSubmitted = r.start?.action === "stop" && (r.steps ?? []).length === 0;
      row._status = t?.step === "Closed" ? "Completed" : t?.action === "reject" ? "Rejected" : neverSubmitted ? "Draft" : "InProgress";
      if (t?.step !== "Closed") row._current_step = t?.step ?? r.start?.step;
      return row;
    });
  }
  return out;
}
