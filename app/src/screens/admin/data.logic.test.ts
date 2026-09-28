import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { worldIntegrity as dataIntegrity } from "@/services/integrity";
import { dataRows, DATA_KEYS } from "./data.logic";

describe("dataRows", () => {
  it("has one row per collection, in the world's own order, with the seed's own counts", () => {
    const w = buildSeedWorld();
    const counts = Object.fromEntries(COLLECTION_KEYS.map((k) => [k, w[k].length])) as Record<(typeof COLLECTION_KEYS)[number], number>;
    const rows = dataRows(counts);
    expect(rows.map((r) => r.key)).toEqual([...COLLECTION_KEYS]);
    expect(rows.find((r) => r.key === "promotions")?.count).toBe(w.promotions.length);
    expect(rows.find((r) => r.key === "claims")?.count).toBe(w.claims.length);
  });
});

describe("DATA_KEYS", () => {
  it("is every collection but the two browser-local ones", () => {
    expect(DATA_KEYS).toContain("promotions");
    expect(DATA_KEYS).not.toContain("aiConversations");
    expect(DATA_KEYS).not.toContain("aiSettings");
    expect(DATA_KEYS).toHaveLength(COLLECTION_KEYS.length - 2);
  });
});

describe("dataIntegrity", () => {
  it("finds no problems in the clean seed world", () => {
    const w = buildSeedWorld();
    const slice = Object.fromEntries(DATA_KEYS.map((k) => [k, w[k]])) as Parameters<typeof dataIntegrity>[0];
    expect(dataIntegrity(slice)).toEqual([]);
  });

  it("catches a broken reference the same way the seed's own integrity check does", () => {
    const w = buildSeedWorld();
    const broken = { ...w, brands: w.brands.map((b, i) => (i === 0 ? { ...b, principalId: "pr-nope" } : b)) };
    const slice = Object.fromEntries(DATA_KEYS.map((k) => [k, broken[k]])) as Parameters<typeof dataIntegrity>[0];
    expect(dataIntegrity(slice).some((e) => e.includes("pr-nope"))).toBe(true);
  });
});
