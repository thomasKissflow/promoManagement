import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS } from "@/domain/types";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { READ_COLLECTION, readCollection, sliceQueryKey, SLICE_ROOT, type ReadableKey } from "./collections";
import { createDemoServices } from "./demo";
import { rootsFor } from "./queryKeys";

const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
const byId = (xs: ReadonlyArray<{ id: string }>) => [...xs].sort((a, b) => a.id.localeCompare(b.id));

describe("readCollection", () => {
  it("reads every screen collection whole, through the contract only", async () => {
    const world = svc.debugWorld();
    const keys = Object.keys(READ_COLLECTION) as ReadableKey[];
    expect(keys.sort()).toEqual(COLLECTION_KEYS.filter((k) => k !== "aiConversations" && k !== "aiSettings").sort());
    for (const key of keys) expect(byId(await readCollection(svc, key)), key).toEqual(byId(world[key]));
  });
  it("sees a write on the next read, and keeps every slice under a root that every write invalidates", async () => {
    const sent = await svc.tradeActivities.submit("PRM-2026-0174", { byPersonId: "ps-rania" });
    expect((await readCollection(svc, "promotions")).find((p) => p.id === "PRM-2026-0174")?.tradeActivity?.stageCode).toBe(sent.tradeActivity.stageCode);
    expect(sent.tradeActivity.stageCode).not.toBe("ACT.REQ");
    expect(sliceQueryKey("claimLines")).toEqual(["summary", "world", "claimLines"]);
    // Engine views read several collections, so a write to any one of them must refetch the whole slice.
    for (const k of COLLECTION_KEYS) expect(rootsFor([k]), k).toContain(SLICE_ROOT);
    expect(rootsFor([])).toContain(SLICE_ROOT);
  });
});
