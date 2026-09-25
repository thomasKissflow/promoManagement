import { describe, expect, it } from "vitest";
import type { Mechanic } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { isFreeGoodsMechanic, isPhotoMechanic, isPriceOffMechanic, isSkuMechanic, isStoreTargetedMechanic, mechanicIdsWhere } from "./mechanics";

describe("mechanic identity from the claim rule", () => {
  const w = buildSeedWorld();
  it("derives, on the seed, exactly the sets the engines used to list by id", () => {
    expect(mechanicIdsWhere(w.mechanics, isPhotoMechanic)).toEqual(new Set(["mech-display", "mech-listing", "mech-sampling"]));
    expect(mechanicIdsWhere(w.mechanics, isPriceOffMechanic)).toEqual(new Set(["mech-price-off"]));
    expect(mechanicIdsWhere(w.mechanics, isSkuMechanic)).toEqual(new Set(["mech-price-off", "mech-foc", "mech-qps", "mech-listing"]));
    expect(mechanicIdsWhere(w.mechanics, isStoreTargetedMechanic)).toEqual(new Set(["mech-display"]));
    expect(mechanicIdsWhere(w.mechanics, isFreeGoodsMechanic)).toEqual(new Set(["mech-foc"]));
  });
  it("reads the rule, so a new mechanic with display's rule behaves like display", () => {
    const display = w.mechanics.find((m) => m.id === "mech-display");
    if (display === undefined) throw new Error("seed");
    const endcap: Mechanic = { ...display, id: "mech-endcap", name: "End-cap", shortName: "End-cap" };
    expect([isPhotoMechanic(endcap), isStoreTargetedMechanic(endcap), isSkuMechanic(endcap), isPriceOffMechanic(endcap), isFreeGoodsMechanic(endcap)]).toEqual([true, true, false, false, false]);
  });
});
