import { describe, expect, it } from "vitest";
import { DAY_MS } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { FLOWS } from "./flows";
import { hydrate, noSeriesCache } from "./hydrate";
import { createKissflowServices } from "./index";
import { flowsFingerprint, SNAPSHOT_MAX_AGE_MS, snapshotUsable, type Snapshot } from "./snapshot";
import type { KfRow } from "./transport";
import { createFixtureTransport } from "./transport-fixture";

const clock = { now: () => Date.parse(DEMO_DESIGN_NOW) + 2 * DAY_MS, worldOffsetMs: 2 * DAY_MS };
const rows: Record<string, KfRow[]> = {
  [FLOWS.principal.id]: [{ _id: "kPr", Principal_Name: "Halden Beverages", Principal_Code: "pr-halden", Market: "UAE" }]
};

async function snap(over: Partial<Snapshot> = {}): Promise<Snapshot> {
  const hydrated = await hydrate(createFixtureTransport(rows), { offsetMs: clock.worldOffsetMs, cache: noSeriesCache });
  return { v: 1, flows: flowsFingerprint(), savedAt: 1_000, hydrated, ...over };
}

describe("this browser's copy of the last Kissflow load", () => {
  it("opens only when recent, from the same flows and the same day's offset, with every flow read", async () => {
    const s = await snap();
    expect(snapshotUsable(s, 1_000 + 60_000, clock.worldOffsetMs)).toBe(true);
    expect(snapshotUsable(undefined, 1_000, clock.worldOffsetMs)).toBe(false);
    expect(snapshotUsable(s, 1_000 + SNAPSHOT_MAX_AGE_MS + 1, clock.worldOffsetMs)).toBe(false);
    expect(snapshotUsable(s, 1_000, clock.worldOffsetMs + DAY_MS)).toBe(false);
    expect(snapshotUsable({ ...s, flows: "other" }, 1_000, clock.worldOffsetMs)).toBe(false);
    expect(snapshotUsable({ ...s, v: 0 }, 1_000, clock.worldOffsetMs)).toBe(false);
    const failed = { ...s, hydrated: { ...s.hydrated, flows: s.hydrated.flows.map((f, i) => (i === 0 ? { ...f, state: "failed" as const } : f)) } };
    expect(snapshotUsable(failed, 1_000, clock.worldOffsetMs)).toBe(false);
  });

  it("the background refresh swaps in the fresh load and keeps it as the copy", async () => {
    const s = await snap();
    const kept: number[] = [];
    const transport = createFixtureTransport({ ...rows, [FLOWS.principal.id]: [...(rows[FLOWS.principal.id] ?? []), { _id: "kPr2", Principal_Name: "Other Co", Principal_Code: "pr-other", Market: "UAE" }] });
    const services = createKissflowServices({ transport, hydrated: s.hydrated, clock, onHydrated: (h) => kept.push(h.world.principals.length) });
    const seen: string[][] = [];
    services.subscribe((c) => seen.push(c.collections));
    expect(await services.refresh()).toBe(true);
    expect(services.connection().hydrated.world.principals).toHaveLength(s.hydrated.world.principals.length + 1);
    expect(kept).toEqual([s.hydrated.world.principals.length + 1]);
    expect(seen[0]).toContain("principals");
  });

  it("the background refresh leaves the copy when a flow fails to read", async () => {
    const s = await snap();
    const services = createKissflowServices({ transport: createFixtureTransport(rows, { failFlows: [FLOWS.principal.id] }), hydrated: s.hydrated, clock });
    expect(await services.refresh()).toBe(false);
    expect(services.connection().hydrated).toBe(s.hydrated);
  });
});
