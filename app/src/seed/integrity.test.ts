import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS } from "@/domain/types";
import { CANONICAL_ISO } from "@/lib/time";
import { integrityErrors } from "./integrity";
import { buildSeedWorld } from "./world";

describe("seed world integrity", () => {
  it("resolves every foreign key and has unique ids", () => {
    expect(integrityErrors(buildSeedWorld())).toEqual([]);
  });
  it("catches a dangling reference", () => {
    const w = buildSeedWorld();
    w.promotionLines[0].skuId = "sku-missing";
    expect(integrityErrors(w)).toEqual([`line ${w.promotionLines[0].id} → skus/sku-missing`]);
  });
  it("stores every date in canonical Dubai form", () => {
    const bad: string[] = [];
    const walk = (v: unknown, path: string): void => {
      if (typeof v === "string") {
        if (/^\d{4}-\d{2}-\d{2}/.test(v) && !CANONICAL_ISO.test(v)) bad.push(`${path}=${v}`);
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (v !== null && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    };
    walk(buildSeedWorld(), "world");
    expect(bad).toEqual([]);
  });
  it("fills every collection except AI conversations", () => {
    const w = buildSeedWorld();
    for (const k of COLLECTION_KEYS) if (k !== "aiConversations") expect(w[k].length, k).toBeGreaterThan(0);
  });
  it("hands out fresh copies", () => {
    const a = buildSeedWorld();
    a.promotions[0].name = "changed";
    expect(buildSeedWorld().promotions[0].name).not.toBe("changed");
  });
});
