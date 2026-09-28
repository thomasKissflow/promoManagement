import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { buildSeedWorld } from "@/seed/world";
import { meProfile, weekStats } from "./me.logic";

async function services() {
  return createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
}

describe("meProfile", () => {
  it("reads Joel's name and title from the seed, and his area from the Dubai stores on his route", () => {
    const w = buildSeedWorld();
    const p = meProfile(w, "ps-joel");
    expect(p).toEqual({ name: "Joel Fernandes", title: "Field Merchandiser", area: "Dubai" });
  });
  it("says no stores yet for someone with no visits on record", () => {
    const w = buildSeedWorld();
    expect(meProfile(w, "ps-leena").area).toBe("No stores yet");
  });
});

describe("weekStats", () => {
  it("counts the three visits scheduled today (2026-09-24) as this week's plan, none of them done yet", () => {
    const w = buildSeedWorld();
    const week = weekStats(w, "ps-joel", DEMO_DESIGN_NOW);
    expect(week).toMatchObject({ visitsPlanned: 3, visitsDone: 0, photosCaptured: 0, usablePhotoShare: null, issuesRaised: 0, issuesFixed: 0 });
  });

  it("counts a photo captured today and a raised-then-fixed issue in the same week", async () => {
    const svc = await services();
    const before = svc.debugWorld().storeVisits.find((v) => v.id === "VS-2026-0149-deira");
    if (before === undefined) throw new Error("fixture visit missing");
    await svc.execution.logUpdate(before.id, { byPersonId: "ps-joel", text: "Price tag wrong, store manager to fix by 4 pm", channel: "typed", issue: { check: "price", owner: "store manager", dueAt: "2026-09-24T16:00:00+04:00" } });
    await svc.execution.addEvidence(
      { visitId: null, promotionId: before.promotionId, storeId: before.storeId, capturedBy: { kind: "field", personId: "ps-joel" }, capturedAt: "2026-09-24T09:30:00+04:00", lat: 25.271, lng: 55.307, geofence: "inside", photo: { kind: "illustration", seed: "week-check", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "pass", label: "Display present" }, { check: "skus", state: "pass", label: "SKUs 1/1" }, { check: "price", state: "pass", label: "Promo price" }], source: "rules", aiConfidence: null },
      { kind: "human", personId: "ps-joel" }
    );
    // A later "now" than the writes, so the fixing photo (09:30) is on record when weekStats reads it.
    const week = weekStats(svc.debugWorld(), "ps-joel", "2026-09-24T10:00:00+04:00");
    expect(week.photosCaptured).toBe(1);
    expect(week.usablePhotoShare).toBe(1);
    expect(week.issuesRaised).toBe(1);
    expect(week.issuesFixed).toBe(1);
  });
});
