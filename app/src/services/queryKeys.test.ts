import { describe, expect, it } from "vitest";
import { COLLECTION_KEYS } from "@/domain/types";
import { rootsFor } from "./queryKeys";

describe("rootsFor", () => {
  it("maps changed collections to query roots and always refreshes the summary", () => {
    expect(rootsFor(["promotions", "promotionLines", "activity"])).toEqual(["promotions", "activity", "summary"]);
    expect(rootsFor([])).toEqual(["summary"]);
  });
  it("knows every collection", () => {
    for (const k of COLLECTION_KEYS) expect(rootsFor([k]).length).toBeGreaterThan(1);
  });
});
