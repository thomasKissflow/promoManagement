import { describe, expect, it } from "vitest";
import { scopeFor } from "@/app/identity";
import { ROLE_ORDER } from "@/app/roles";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { LIVE_COUNTS_ERROR, placeholderStats } from "./placeholderStats";

const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });

describe("live counts error copy", () => {
  it("names the button it offers, which refetches, instead of a reload", () => {
    expect(LIVE_COUNTS_ERROR.body).toContain(LIVE_COUNTS_ERROR.actionLabel);
    expect(LIVE_COUNTS_ERROR.body.toLowerCase()).not.toContain("reload");
  });
});

describe("placeholderStats", () => {
  it("gives every role two to four live counts", async () => {
    for (const role of ROLE_ORDER) {
      const stats = placeholderStats(role, await svc.summary(scopeFor(role, await svc.masters.people())));
      expect(stats.length).toBeGreaterThanOrEqual(2);
      expect(stats.length).toBeLessThanOrEqual(4);
    }
  });
  it("shows the story's counts at the design instant", async () => {
    expect(placeholderStats("claims", await svc.summary())).toEqual([
      { label: "Exceptions", value: 2 },
      { label: "Lines awaiting a decision", value: 2 },
      { label: "Open disputes", value: 3 },
      { label: "Disputes past SLA", value: 1 }
    ]);
    expect(placeholderStats("retail", await svc.summary(scopeFor("retail", await svc.masters.people()))).map((s) => s.value)).toEqual([1, 5, 1, 2]);
    expect(placeholderStats("trade", await svc.summary()).map((s) => s.value)).toEqual([4, 4, 3, 1]);
  });
});
