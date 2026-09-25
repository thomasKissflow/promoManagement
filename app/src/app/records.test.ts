import { describe, expect, it } from "vitest";
import { RECORD_ROUTES } from "@/screens/shared/links";
import { RECORD_PAGES } from "./pages";

describe("record links and record pages", () => {
  it("register a record screen for every place a 2D screen links a record to", () => {
    const linked = Object.values(RECORD_ROUTES).flatMap((byRole) => Object.entries(byRole).map(([role, slug]) => `${role}/${slug}`));
    expect(linked.filter((key) => RECORD_PAGES[key] === undefined)).toEqual([]);
  });
});
