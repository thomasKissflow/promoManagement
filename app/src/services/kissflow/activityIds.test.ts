// live-03: a new activity row never repeats an ACT id a left-out [TEST] / [RETIRED] row already holds in Kissflow.
import { describe, expect, it } from "vitest";
import type { ActivityEntry } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { createFakeKissflow } from "./fakeTransport";
import { FLOWS } from "./flows";
import { hydrate, noSeriesCache } from "./hydrate";
import { renumberNewActivity } from "./index";
import { activityIdFloorOf } from "./inverse";

const row = (id: string): ActivityEntry => ({ id, at: "2026-09-24T09:00:00+04:00", actor: { kind: "human", personId: "ps-mariam" }, action: "activity.updated", recordRef: { kind: "promotion", id: "PRM-2026-0142" }, summary: "x", note: null });

describe("activity ids above the left-out rows (live-03)", () => {
  it("reads the floor over every PG Activity Log title, a [TEST] row's included, though the world leaves it out", async () => {
    const seed = buildSeedWorld();
    const fake = createFakeKissflow({ d22Applied: true });
    fake.seedWorld(seed);
    fake.seedRows({ [FLOWS.activityLog.id]: [{ _id: "test-log-1", Log_Title: "ACT-0400 · Logged a notice: [TEST] Contract notice" }] });
    const h = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect(h.world.activity.some((a) => a.id === "ACT-0400")).toBe(false);
    expect(h.activityIdFloor).toBe(400);
    expect(activityIdFloorOf([{ _id: "a", Log_Title: "ACT-0012 · x" }, { _id: "b", Log_Title: "[RETIRED] ACT-0099 · y" }, { _id: "c" }])).toBe(99);
  });
  it("renumbers the rows a write added from the floor up, and leaves them when they are already above it", () => {
    const before = [row("ACT-0168")];
    const after = [...before, row("ACT-0169"), row("ACT-0170")];
    renumberNewActivity(before, after, 400);
    expect(after.map((a) => a.id)).toEqual(["ACT-0168", "ACT-0401", "ACT-0402"]);
    const above = [...before, row("ACT-0169")];
    renumberNewActivity(before, above, 100);
    expect(above.map((a) => a.id)).toEqual(["ACT-0168", "ACT-0169"]);
  });
});
