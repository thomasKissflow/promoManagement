import { describe, expect, it } from "vitest";
import { PAGES, RECORD_PAGES } from "./pages";
import { registryKeyErrors } from "./registry";
import { recordPath, ROLE_ORDER, ROLES } from "./roles";

describe("screen registries", () => {
  it("only register screens for real nav pages", () => {
    expect(registryKeyErrors([...Object.keys(PAGES), ...Object.keys(RECORD_PAGES)])).toEqual([]);
  });
  it("give every nav page a real screen (no placeholder is left)", () => {
    const missing = ROLE_ORDER.flatMap((r) => ROLES[r].nav.map((pg) => `${r}/${pg.slug}`)).filter((k) => PAGES[k] === undefined);
    expect(missing).toEqual([]);
  });
  it("catch a mistyped slug, an unknown role and a stray segment", () => {
    expect(registryKeyErrors(["claims/inbox", "claims/inboxx", "nobody/desk", "trade/promotions/extra"])).toEqual(["claims/inboxx", "nobody/desk", "trade/promotions/extra"]);
  });
  it("builds record paths with the id encoded", () => {
    expect(recordPath("claims", "inbox", "DN-PG-2291")).toBe("/claims/inbox/DN-PG-2291");
    expect(recordPath("trade", "promotions", "A/B")).toBe("/trade/promotions/A%2FB");
  });
});
