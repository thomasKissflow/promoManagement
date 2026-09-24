import { describe, expect, it } from "vitest";
import { findPage, isRoleKey, pagePath, ROLE_ORDER, ROLES } from "./roles";

describe("roles", () => {
  it("covers the 8 agreed roles plus Admin (DECISIONS D6)", () => {
    expect(ROLE_ORDER).toEqual(["executive", "claims", "trade", "finance", "approver", "field", "principal", "retail", "admin"]);
  });
  it("lands every role on one of its own nav pages", () => {
    for (const k of ROLE_ORDER) expect(findPage(k, ROLES[k].landing)).toBeDefined();
  });
  it("keeps slugs unique within a role", () => {
    for (const k of ROLE_ORDER) {
      const slugs = ROLES[k].nav.map((p) => p.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });
  it("gives the field merchandiser a phone shell with at most five tabs", () => {
    expect(ROLES.field.device).toBe("phone");
    expect(ROLES.field.nav.length).toBeLessThanOrEqual(5);
  });
  it("marks the principal and retail partner as external", () => {
    expect(ROLES.principal.side).toBe("external");
    expect(ROLES.retail.side).toBe("external");
  });
  it("builds paths and validates keys", () => {
    expect(pagePath("claims", "desk")).toBe("/claims/desk");
    expect(isRoleKey("trade")).toBe(true);
    expect(isRoleKey("hacker")).toBe(false);
  });
});
