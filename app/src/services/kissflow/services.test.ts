import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "../demo";
import { FLOW_LIST, FLOWS } from "./flows";
import { hydrate, type SeriesCache } from "./hydrate";
import { createKissflowServices, WRITE_METHODS } from "./index";
import planCounts from "./plan-counts.json";
import type { KfRow } from "./transport";
import { createFixtureTransport } from "./transport-fixture";

const clock = { now: () => Date.parse(DEMO_DESIGN_NOW) + 2 * DAY_MS, worldOffsetMs: 2 * DAY_MS };
const rows: Record<string, KfRow[]> = {
  [FLOWS.principal.id]: [{ _id: "kPr", Principal_Name: "Halden Beverages", Principal_Code: "pr-halden", Market: "UAE" }],
  [FLOWS.sellOut.id]: [],
  [FLOWS.promotion.id]: [
    { _id: "kPrm", Promotion_Title: "Summer", Promotion_Reference: "PRM-2026-0131", Principal: { _id: "kPr" }, Start_Date: "2026-07-01", End_Date: "2026-07-31", Planned_Spend: 0, _status: "Draft", _current_step: "Proposal" }
  ]
};

function memoryCache(): SeriesCache & { sets: string[] } {
  const m = new Map<string, KfRow[]>();
  const sets: string[] = [];
  return { sets, get: (id) => m.get(id), set: (id, r) => (sets.push(id), m.set(id, r)) };
}

describe("the Kissflow flows", () => {
  it("name every flow the seeding plan fills, with the same Kissflow ids", () => {
    // plan-counts.json is the backend seeding plan (npm run kf:plan-counts), in seeding order; the app reads in its own order.
    const pairs = (xs: Array<[string, string]>) => xs.map(([id, name]) => `${id} ${name}`).sort();
    // PG Posting Line (rebase T3.1) is filled by the services and kf:rebase seed-s3, not by the backend seeding plan.
    // PG Change Request (rebase Phase 4) is filled by the services and kf:rebase seed-s4, not the backend seeding plan.
    // The six Phase 5 flows are filled by the services and kf:rebase seed-s5, not the backend seeding plan.
    const NOT_IN_PLAN = new Set(["PG_Posting_Line_A00", "PG_Change_Request_A00", "PG_Agreement_Element_A00", "PG_Trade_Agreement_A00", "PG_Agreement_Term_A00", "PG_Agreement_Annexure_A00", "PG_Rebate_Settlement_A00", "PG_Rebate_Accrual_A00"]);
    expect(pairs(FLOW_LIST.filter((f) => !NOT_IN_PLAN.has(f.id)).map((f) => [f.id, f.name]))).toEqual(pairs(planCounts.flows.map((f) => [f.flowId, f.flow])));
    expect(planCounts.totals.rows).toBe(planCounts.flows.reduce((n, f) => n + f.rows, 0));
    expect(FLOW_LIST.filter((f) => f.family === "process").every((f) => (f.columns ?? []).includes("_current_step"))).toBe(true);
  });
});

describe("hydrate", () => {
  it("reads every flow with progress, shifts the design-date world by the whole-day offset and reports per-flow errors", async () => {
    const transport = createFixtureTransport(rows, { failFlows: [FLOWS.dispute.id] });
    const seen: number[] = [];
    const h = await hydrate(transport, { offsetMs: clock.worldOffsetMs, cache: memoryCache(), onProgress: (p) => seen.push(p.flows.filter((f) => f.state !== "waiting").length) });
    expect(h.flows).toHaveLength(FLOW_LIST.length);
    expect(seen.at(-1)).toBe(FLOW_LIST.length);
    expect(h.world.promotions[0]).toMatchObject({ id: "PRM-2026-0131", start: "2026-07-03T00:00:00+04:00", stage: "proposal", status: "draft" });
    const failed = h.flows.filter((f) => f.state === "failed");
    expect(failed.map((f) => f.name)).toEqual(["PG Dispute"]);
    expect(failed[0]?.error).toContain("403 PermissionDenied");
  });

  it("reads a configuration flow this role may not read as empty and restricted, not as a failed load (an external login)", async () => {
    const internalOnly = FLOW_LIST.filter((f) => f.restrictedOk === true && !["activityType", "stageMap", "disputeRoute"].includes(f.key));
    expect(internalOnly).toHaveLength(10);
    const h = await hydrate(createFixtureTransport(rows, { failFlows: internalOnly.map((f) => f.id) }), { offsetMs: 0, cache: memoryCache() });
    expect(h.flows.filter((f) => f.state === "failed")).toEqual([]);
    expect(h.flows.filter((f) => f.state === "restricted").map((f) => f.key)).toEqual(internalOnly.map((f) => f.key));
    expect(h.world.approverDirectory).toEqual([]);
    expect(h.world.promotions.map((p) => p.id)).toEqual(["PRM-2026-0131"]);
    // A refusal on a flow every role needs still fails the load, and so does any other error on a configuration flow.
    const other = { ...createFixtureTransport(rows), listAll: async () => Promise.reject(new Error("502 Bad Gateway")) };
    expect((await hydrate(other, { offsetMs: 0, cache: memoryCache(), flows: [FLOWS.legalEntity] })).flows[0]?.state).toBe("failed");
  });
  it("reads sell-out and ERP invoices once per session", async () => {
    const cache = memoryCache();
    const series = { ...rows, [FLOWS.sellOut.id]: [{ _id: "kSo", Sell_Out_Title: "SO-1", Week_Start: "2026-07-06", Units_Sold: 10 }] };
    const first = await hydrate(createFixtureTransport(series), { offsetMs: 0, cache });
    expect(cache.sets).toEqual([FLOWS.sellOut.id]);
    const second = await hydrate(createFixtureTransport({ ...rows, [FLOWS.sellOut.id]: [] }), { offsetMs: 0, cache });
    expect(first.flows.find((f) => f.key === "sellOut")?.state).toBe("done");
    expect(second.flows.find((f) => f.key === "sellOut")).toMatchObject({ state: "cached", rows: 1 });
    expect(second.world.sellOut.map((s) => s.id)).toEqual(["SO-1"]);
  });
});

describe("the Kissflow services", () => {
  it("serve reads from the hydrated world", async () => {
    const transport = createFixtureTransport(rows);
    const hydrated = await hydrate(transport, { offsetMs: clock.worldOffsetMs, cache: memoryCache() });
    const s = createKissflowServices({ transport, hydrated, clock });
    expect(s.kind).toBe("kissflow");
    expect((await s.promotions.list()).map((p) => p.id)).toEqual(["PRM-2026-0131"]);
    expect((await s.masters.principals())[0]?.name).toBe("Halden Beverages");
    expect((await s.summary()).counts.promotions).toBe(1);
  });

  it("refuse a write the rules refuse without calling Kissflow, and report a write Kissflow cannot take plainly", async () => {
    const transport = createFixtureTransport(rows);
    const hydrated = await hydrate(transport, { offsetMs: clock.worldOffsetMs, cache: memoryCache() });
    const s = createKissflowServices({ transport, hydrated, clock });
    await expect(s.tradeActivities.approve("PRM-2026-0131", { byPersonId: "ps-arjun" })).rejects.toMatchObject({ code: "invalid_state" });
    expect(transport.trace).toHaveLength(FLOW_LIST.length);
    // The fixture has no REST: a write the rules allow is refused with what the transport said, and nothing is kept.
    const before = s.debugWorld().activity.length;
    await expect(s.activity.append({ actor: { kind: "agent", agent: "budget_guardian" }, action: "note.added", recordRef: { kind: "promotion", id: "PRM-2026-0131" }, summary: "Called", note: null })).rejects.toMatchObject({ code: "invalid_state", message: expect.stringMatching(/^Kissflow did not answer the change to PG Activity Log ACT-0001 \(The fixture transport has no REST\)\. Nothing was changed in Kissflow\. Try again\.$/) });
    expect(s.debugWorld().activity.length).toBe(before);
    expect(s.writeLog().at(-1)).toMatchObject({ ok: false });
  });

  it("cover every method of the contract: each is a read or a listed write", () => {
    const demo = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() }) as unknown as Record<string, unknown>;
    const reads = new Set(["principals", "brands", "categories", "skus", "retailPartners", "stores", "mechanics", "seasonalWindows", "authorityRules", "policy", "people", "person", "list", "get", "budgets", "requests", "lines", "terms", "readiness", "visits", "evidence", "sellOut", "erpInvoices", "matchResults", "creditNotes", "payments", "scorecards", "recommendations", "aiOutputs", "runs", "policies", "myTasks", "changeRequests", "elements", "accruals", "settlements"]);
    const unlisted: string[] = [];
    for (const api of Object.keys(WRITE_METHODS)) {
      const listed = new Set<string>(WRITE_METHODS[api as keyof typeof WRITE_METHODS]);
      for (const m of Object.keys(demo[api] as object)) if (!reads.has(m) && !listed.has(m)) unlisted.push(`${api}.${m}`);
    }
    expect(unlisted).toEqual([]);
  });
});
