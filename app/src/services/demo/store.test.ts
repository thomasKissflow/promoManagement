import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { DEMO_DESIGN_NOW, SEED_VERSION } from "@/seed/constants";
import { ServiceError } from "../contracts";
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
  it("refuses and rolls back a write that would over-pay a line (the over-allocation net)", () => {
    const storage = memoryStore();
    const store = createDemoStore({ storage, offsetMs: 0, now });
    const overpay = () =>
      store.write(["settlements", "creditNotes"], (w) => {
        w.settlements.push({ id: "STL-2026-0400", claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L1", amount: 80_000 }, { lineId: "DN-PG-2291-L1", amount: 80_000 }], amount: 160_000, approvedBy: { kind: "human", personId: "ps-mariam" }, approvedAt: DEMO_DESIGN_NOW, status: "approved", erpPosting: "queued", creditNoteId: "CN-2026-0500" });
        w.creditNotes.push({ id: "CN-2026-0500", settlementId: "STL-2026-0400", partnerId: "rp-palmgate", amount: 160_000, issuedAt: DEMO_DESIGN_NOW, language: "en+ar", format: "e_invoice_style", status: "issued" });
      });
    expect(overpay).toThrow(ServiceError);
    expect(overpay).toThrow("This change was not saved: claim line DN-PG-2291-L1 is settled beyond its accepted amount.");
    expect(store.world().settlements.some((st) => st.id === "STL-2026-0400")).toBe(false);
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
  });
  it("refuses a write that leaves a stale line spend (the draft-lines net)", () => {
    const store = createDemoStore({ storage: memoryStore(), offsetMs: 0, now });
    const stale = () =>
      store.write(["promotionLines"], (w) => {
        const l = w.promotionLines.find((x) => x.id === "PRM-2026-0172-L1");
        if (l !== undefined) l.plannedQty *= 2;
      });
    expect(stale).toThrow("This change was not saved: promotion line PRM-2026-0172-L1 spend is not quantity × rate.");
    expect(store.world().promotionLines.find((x) => x.id === "PRM-2026-0172-L1")?.plannedQty).toBe(10_000);
  });
  it("loads the seed and drops the snapshot when its collections are missing", () => {
    const storage = memoryStore({ [SNAPSHOT_KEY]: JSON.stringify({ version: SEED_VERSION, offsetMs: 0, collections: null }) });
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(store.world().promotions).toHaveLength(24);
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
  });
  it("loads the seed and drops the snapshot when a saved collection is not an array", () => {
    const storage = memoryStore({ [SNAPSHOT_KEY]: JSON.stringify({ version: SEED_VERSION, offsetMs: 0, collections: { promotions: { "PRM-2026-0142": { name: "not a list" } } } }) });
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill");
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
  });
  it("loads the seed and drops the snapshot when a saved record is malformed", () => {
    const storage = memoryStore({ [SNAPSHOT_KEY]: JSON.stringify({ version: SEED_VERSION, offsetMs: 0, collections: { promotions: [{ id: "PRM-2026-0142", name: "half a record" }] } }) });
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(store.world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("Summer Chill");
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
  });
  it("discards a snapshot from a different seed fingerprint", () => {
    const storage = memoryStore({ [SNAPSHOT_KEY]: JSON.stringify({ version: SEED_VERSION ^ 1, offsetMs: 0, collections: {} }) });
    createDemoStore({ storage, offsetMs: 0, now });
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
  });
  it("saves nothing until a write, then only the collections written so far", () => {
    const storage = memoryStore();
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(storage.get(SNAPSHOT_KEY)).toBeNull();
    const savedKeys = () => Object.keys((JSON.parse(storage.get(SNAPSHOT_KEY) ?? "{}") as { collections: Record<string, unknown> }).collections).sort();
    store.write(["promotions"], rename("one write"));
    expect(savedKeys()).toEqual(["activity", "promotions"]);
    store.write(["claims"], () => undefined);
    expect(savedKeys()).toEqual(["activity", "claims", "promotions"]);
    // The dirty set survives a reload: a later write still saves the earlier collections.
    createDemoStore({ storage, offsetMs: 0, now }).write(["disputes"], () => undefined);
    expect(savedKeys()).toEqual(["activity", "claims", "disputes", "promotions"]);
    expect(createDemoStore({ storage, offsetMs: 0, now }).world().promotions.find((p) => p.id === "PRM-2026-0142")?.name).toBe("one write");
  });
  it("keeps a refused write out of the dirty set", () => {
    const storage = memoryStore();
    const store = createDemoStore({ storage, offsetMs: 0, now });
    expect(() =>
      store.write(["claims"], () => {
        throw new Error("refused");
      })
    ).toThrow("refused");
    store.write(["promotions"], () => undefined);
    expect(Object.keys((JSON.parse(storage.get(SNAPSHOT_KEY) ?? "{}") as { collections: Record<string, unknown> }).collections).sort()).toEqual(["activity", "promotions"]);
  });
});
