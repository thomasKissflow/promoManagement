import { describe, expect, it } from "vitest";
import { hashString } from "@/lib/rng";
import { SEED_VERSION } from "./constants";
import { buildSeedWorld } from "./world";

describe("SEED_VERSION", () => {
  it("is the fingerprint of the seed content, so any seed change discards old demo snapshots", () => {
    const fingerprint = hashString(JSON.stringify(buildSeedWorld()));
    expect(SEED_VERSION, `the seed changed: set SEED_VERSION in seed/constants.ts to ${fingerprint}`).toBe(fingerprint);
  });
});
