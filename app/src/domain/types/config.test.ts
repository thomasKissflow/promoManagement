import { describe, expect, it } from "vitest";
import { APPROVAL_PRESETS, CONFIG_COLLECTION_KEYS, CONFIG_POLICY_DEFAULTS, DIRECTORY_SCOPE_KEYS, POSITIONS, type ConfigWorld, type DirectoryScope } from "./index";

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

describe("configuration types (design v2 §3)", () => {
  it("list every configuration collection exactly once", () => {
    const exhaustive: Exact<(typeof CONFIG_COLLECTION_KEYS)[number], keyof ConfigWorld> = true;
    expect(exhaustive).toBe(true);
    expect(new Set(CONFIG_COLLECTION_KEYS).size).toBe(CONFIG_COLLECTION_KEYS.length);
    expect(CONFIG_COLLECTION_KEYS).toHaveLength(15);
  });
  it("list every directory scope column exactly once", () => {
    const exhaustive: Exact<(typeof DIRECTORY_SCOPE_KEYS)[number], keyof DirectoryScope> = true;
    expect(exhaustive).toBe(true);
    expect(DIRECTORY_SCOPE_KEYS).toHaveLength(7);
  });
  it("name seven generic positions and four presets whose controls match decisions D27 and D33", () => {
    expect(POSITIONS.map((p) => p.label)).toEqual(["Key Account Lead", "Sales Manager", "Sales Unit Head", "Commercial Director", "Finance Reviewer", "Posting Approver", "Finance Controller"]);
    expect(APPROVAL_PRESETS.reference.controls).toEqual({ noMatch: "skip", sod: "off" });
    expect(APPROVAL_PRESETS.governed.controls).toEqual({ noMatch: "block", sod: "next_candidate" });
    expect(CONFIG_POLICY_DEFAULTS["routing.preset"]).toBe("governed");
    expect(CONFIG_POLICY_DEFAULTS["settler.mayApprovePosting"]).toBe(false);
  });
});
