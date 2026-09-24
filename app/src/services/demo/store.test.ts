import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { DEMO_DESIGN_NOW, SEED_VERSION } from "@/seed/constants";
import { createDemoStore, SNAPSHOT_KEY } from "./store";

const now = () => Date.parse(DEMO_DESIGN_NOW);
const rename = (name: string) => (w: { promotions: Array<{ id: string; name: string }> }) => {
  const p = w.promotions.find((x) => x.id === "PRM-2026-0142");
  if (p !== undefined) p.name = name;
};

describe("demo store", () => {
  it("starts from the seed shifted by the world offset", () => {
    const store = createDemoStore({ storage: memoryStore(), offsetMs: 7 * DAY_MS, now });
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.start).toBe("2026-07-08T00:00:00+04:00");
    expect(store.nowIso()).toBe(DEMO_DESIGN_NOW);
  });
  it("saves a snapshot without the static series, notifies, and reloads it", () => {
    const storage = memoryStore();
    const store = createDemoStore({ storage, offsetMs: 0, now });
    const heard: string[][] = [];
    store.subscribe((c) => heard.push(c.collections));
    store.write(["promotions"], rename("Summer Chill (edited)"));
    expect(heard).toEqual([["promotions", "activity"]]);
    const saved = JSON.parse(storage.get(SNAPSHOT_KEY) ?? "{}") as { collections: Record<string, unknown> };
    expect(saved.collections.sellOut).toBeUndefined();
    expect(createDemoStore({ storage, offsetMs: 0, now }).world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill (edited)");
  });
  it("re-dates a saved snapshot when the app opens on a later day", () => {
    const storage = memoryStore();
    createDemoStore({ storage, offsetMs: 0, now }).write(["promotions"], rename("kept"));
    const later = createDemoStore({ storage, offsetMs: 3 * DAY_MS, now });
    const sc = later.world().promotions.find((p) => p.id === "PRM-2026-0142");
    expect(sc?.name).toBe("kept");
    expect(sc?.start).toBe("2026-07-04T00:00:00+04:00");
    expect(later.world().sellOut[0].weekStart).toBe("2025-09-25T00:00:00+04:00");
  });
  it("rolls back a write that throws and ignores an unreadable snapshot", () => {
    const storage = memoryStore({ [SNAPSHOT_KEY]: "{not json" });
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(() =>
      store.write(["promotions"], (w) => {
        rename("half-done")(w);
        throw new Error("refused");
      })
    ).toThrow("refused");
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill");
  });
  it("ignores a saved snapshot whose version does not match the current seed", () => {
    const storage = memoryStore({
      [SNAPSHOT_KEY]: JSON.stringify({ version: SEED_VERSION + 1, offsetMs: 0, collections: { promotions: [{ id: "PRM-2026-0142", name: "Stale from an old build" }] } })
    });
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill");
  });
  it("resets to the seed, clears the snapshot and tells every listener", () => {
    const storage = memoryStore();
    const store = createDemoStore({ storage, offsetMs: 0, now });
    store.write(["promotions"], rename("gone after reset"));
    let heard = 0;
    store.subscribe(() => (heard += 1));
    store.reset();
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill");
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
    expect(heard).toBe(1);
  });
});
