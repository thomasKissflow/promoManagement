import { describe, expect, it } from "vitest";
import { registryKeyErrors } from "@/app/registry";
import { RECORD_ROUTES, recordHref } from "./links";

describe("record links", () => {
  it("only route records under real nav pages", () => {
    const keys = Object.values(RECORD_ROUTES).flatMap((byRole) => Object.entries(byRole).map(([role, slug]) => `${role}/${slug}`));
    expect(registryKeyErrors(keys)).toEqual([]);
  });
  it("builds a role's record path, or null when the role has none", () => {
    expect(recordHref("claims", "claim", "DN-PG-2291")).toBe("/claims/inbox/DN-PG-2291");
    expect(recordHref("executive", "claim", "DN-PG-2291")).toBe("/executive/money-trail/DN-PG-2291");
    expect(recordHref("retail", "promotion", "PRM-2026-0142")).toBeNull();
    expect([recordHref("trade", "draft", "PRM-2027-0007"), recordHref("finance", "draft", "PRM-2027-0007")]).toEqual(["/trade/new/PRM-2027-0007", null]);
    expect([recordHref("finance", "decision", "PRM-2027-0007"), recordHref("approver", "decision", "PRM-2027-0007"), recordHref("trade", "decision", "PRM-2027-0007")]).toEqual(["/finance/approvals/PRM-2027-0007", "/approver/decisions/PRM-2027-0007", null]);
    expect([recordHref("finance", "promotion", "PRM-2026-0158"), recordHref("approver", "promotion", "PRM-2026-0158")]).toEqual(["/finance/funds/PRM-2026-0158", "/approver/portfolio/PRM-2026-0158"]);
    expect([recordHref("claims", "creditNote", "CN-2026-0418"), recordHref("retail", "creditNote", "CN-2026-0418"), recordHref("executive", "creditNote", "CN-2026-0418")]).toEqual(["/claims/settlements/CN-2026-0418", "/retail/credit-notes/CN-2026-0418", null]);
    // The encode side of the record-id round trip (claim-record.spec.ts checks the decode side through the hash route).
    expect(recordHref("claims", "claim", "DN/NOPE")).toBe("/claims/inbox/DN%2FNOPE");
  });
});
