import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { createDemoServices } from "@/services/demo";
import { issueResolved, issuesView } from "./issues.logic";

const joel = { kind: "human" as const, personId: "ps-joel" };
// PRM-2026-0149's Deira visit: completed, at a Dubai store, so ps-joel is its merchandiser (seed/execution.ts).
const VISIT_ID = "VS-2026-0149-deira";

async function services() {
  return createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
}

describe("issuesView", () => {
  it("shows no issues before any update raises one", () => {
    const w = { storeVisits: [], evidence: [], promotions: [], stores: [], people: [] };
    expect(issuesView(w, "ps-joel", DEMO_DESIGN_NOW)).toEqual({ open: [], resolved: [] });
  });

  it("lists a raised price issue as open, then resolved once a later photo shows the price tag passing", async () => {
    const svc = await services();
    await svc.execution.logUpdate(VISIT_ID, { byPersonId: "ps-joel", text: "Price tag still shows the old price, store manager to fix by 4 pm", channel: "typed", issue: { check: "price", owner: "store manager", dueAt: "2026-09-24T16:00:00+04:00" } });
    let v = issuesView(svc.debugWorld(), "ps-joel", DEMO_DESIGN_NOW);
    expect(v.resolved).toEqual([]);
    expect(v.open).toHaveLength(1);
    expect(v.open[0]).toMatchObject({ visitId: VISIT_ID, storeName: "Palmgate Deira", promotionName: "Back to School Hair Care", check: "price", label: "Price issue", owner: "store manager", resolved: false });

    const visit = svc.debugWorld().storeVisits.find((x) => x.id === VISIT_ID);
    const photo = svc.debugWorld().evidence.find((e) => e.visitId === VISIT_ID);
    if (visit === undefined || photo === undefined) throw new Error("fixture visit or photo missing");
    await svc.execution.addEvidence(
      { visitId: VISIT_ID, promotionId: visit.promotionId, storeId: visit.storeId, capturedBy: { kind: "field", personId: "ps-joel" }, capturedAt: "2026-09-24T09:10:00+04:00", lat: photo.lat, lng: photo.lng, geofence: "inside", photo: { kind: "illustration", seed: "deira-refix", display: true, priceTag: "promo", brandHue: photo.photo.brandHue }, verdicts: [{ check: "display", state: "pass", label: "Display present" }, { check: "skus", state: "pass", label: "SKUs 1/1" }, { check: "price", state: "pass", label: "Promo price" }], source: "rules", aiConfidence: null },
      joel
    );
    // A later "now" than the writes, so the fixing photo (09:10) is on record when issuesView reads it.
    v = issuesView(svc.debugWorld(), "ps-joel", "2026-09-24T10:00:00+04:00");
    expect(v.open).toEqual([]);
    expect(v.resolved).toHaveLength(1);
    expect(v.resolved[0]).toMatchObject({ visitId: VISIT_ID, check: "price", resolved: true });
  });

  it("issueResolved reads the newest photo only, ignoring an older one that still fails", () => {
    const older = { id: "e1", visitId: null, promotionId: "p1", storeId: "s1", capturedAt: "2026-01-01T10:00:00+04:00", capturedBy: { kind: "field" as const, personId: "ps-joel" }, lat: 0, lng: 0, geofence: "inside" as const, photo: { kind: "illustration" as const, seed: "a", display: true, priceTag: "old" as const, brandHue: 0 }, verdicts: [{ check: "price" as const, state: "fail" as const, label: "Old price tag" }], source: "rules" as const, aiConfidence: null, override: null };
    const newer = { ...older, id: "e2", capturedAt: "2026-01-02T10:00:00+04:00", verdicts: [{ check: "price" as const, state: "pass" as const, label: "Promo price" }] };
    expect(issueResolved([older, newer], "p1", "s1", "price")).toBe(true);
    expect(issueResolved([older], "p1", "s1", "price")).toBe(false);
    expect(issueResolved([older, newer], "p1", "s1", "display")).toBe(false);
  });
});
