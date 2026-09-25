import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { inboxRows } from "./inbox.logic";

describe("inboxRows", () => {
  const w = buildSeedWorld();
  it("lists every document newest first, with the Claim Intake run that read it", () => {
    const all = inboxRows(w, "all");
    expect(all).toHaveLength(w.claims.length);
    expect(all[0].claim.id).toBe("DF-CLM-0615");
    expect(all.every((r, i) => i === 0 || all[i - 1].claim.receivedAt >= r.claim.receivedAt)).toBe(true);
    expect(all.find((r) => r.claim.id === "DN-PG-2291")).toMatchObject({ partnerName: "Palmgate Hypermarkets", promotionName: "Summer Chill", lines: 5, undecided: 190_800, intakeRun: { id: "AR-INT-DN-PG-2291" } });
  });
  it("narrows to the documents still open", () => {
    const open = inboxRows(w, "open");
    expect(open.map((r) => r.claim.id)).toEqual(w.claims.filter((c) => c.status === "open").sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).map((c) => c.id));
    expect(open.every((r) => r.claim.status === "open")).toBe(true);
  });
});
