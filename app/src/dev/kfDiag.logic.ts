// Pure helpers behind /dev/kf, kept out of the component so they can be unit tested.
import { DAY_MS } from "@/lib/time";
import type { FlowLoad, Hydrated } from "@/services/kissflow/hydrate";
import type { Tone } from "@/ui/StatusChip";

export interface FlowRow {
  flowId: string;
  flow: string;
  read: number | null;
  plan: number;
  state: string;
  tone: Tone | null;
}

/** One row per planned flow: rows read (null before any load) against the seeding plan's count. */
export function flowRows(plan: ReadonlyArray<{ flow: string; flowId: string; rows: number }>, loads: readonly FlowLoad[]): FlowRow[] {
  const byId = new Map(loads.map((l) => [l.flowId, l]));
  return plan.map((p) => {
    const l = byId.get(p.flowId);
    if (l === undefined) return { flowId: p.flowId, flow: p.flow, read: null, plan: p.rows, state: "not read", tone: null };
    if (l.state === "failed") return { flowId: p.flowId, flow: p.flow, read: l.rows, plan: p.rows, state: `failed: ${l.error ?? "unknown error"}`, tone: "critical" };
    if (l.state === "restricted") return { flowId: p.flowId, flow: p.flow, read: 0, plan: p.rows, state: "not shared with this role (read as empty)", tone: null };
    if (l.state === "waiting" || l.state === "loading") return { flowId: p.flowId, flow: p.flow, read: l.rows, plan: p.rows, state: l.state === "loading" ? "reading…" : "waiting", tone: null };
    const cached = l.state === "cached" ? " (this session's copy)" : "";
    if (l.rows === p.rows) return { flowId: p.flowId, flow: p.flow, read: l.rows, plan: p.rows, state: `matches the plan${cached}`, tone: "proof" };
    return { flowId: p.flowId, flow: p.flow, read: l.rows, plan: p.rows, state: l.rows < p.rows ? `${p.rows - l.rows} not in Kissflow yet${cached}` : `${l.rows - p.rows} more than planned${cached}`, tone: "attention" };
  });
}

export function loadSummary(h: Hydrated): { flows: number; rows: number; failed: number; seconds: string; offsetDays: number } {
  return {
    flows: h.flows.length,
    rows: h.flows.reduce((a, f) => a + f.rows, 0),
    failed: h.flows.filter((f) => f.state === "failed").length,
    seconds: (h.ms / 1000).toFixed(1),
    offsetDays: Math.round(h.offsetMs / DAY_MS)
  };
}
