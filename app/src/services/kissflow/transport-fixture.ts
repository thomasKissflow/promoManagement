// Canned Kissflow rows behind the transport interface: unit tests and the offline payload replay (kf:check --replay).
import type { FlowDef } from "./flows";
import { pageAll, traced, type CallTrace, type KfRow, type KfTransport, type TransportStatus } from "./transport";

export function createFixtureTransport(rowsByFlowId: Record<string, KfRow[]>, opts: { label?: string; failFlows?: string[] } = {}): KfTransport {
  const trace: CallTrace[] = [];
  return {
    kind: "fixture",
    trace,
    async listAll(flow: FlowDef, list) {
      return traced(trace, `${flow.name} (fixture)`, async () => {
        if (opts.failFlows?.includes(flow.id)) throw new Error(`403 PermissionDenied: ${flow.name} is not readable by this user (fixture)`);
        const all = rowsByFlowId[flow.id] ?? [];
        return pageAll(async (page) => all.slice((page - 1) * list.pageSize, page * list.pageSize), list);
      }, (r) => r.length);
    },
    async api() {
      throw new Error("The fixture transport has no REST");
    },
    status: (): TransportStatus => ({ kind: "fixture", label: opts.label ?? "Fixture rows (tests)", user: null, accountId: null, appId: null, facts: {} })
  };
}
