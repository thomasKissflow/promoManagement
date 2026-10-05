import { describe, expect, it } from "vitest";
import { freshServices, SC, toPrincipalAcceptance } from "../shared/flows.testkit";
import { reviewCloseView } from "./reviewClose.logic";

describe("reviewCloseView · Close review only at ACT.REVIEW (D61)", () => {
  it("0137 waits at Review on the seed: Close review as the initiator", () => {
    const v = reviewCloseView(freshServices().debugWorld(), "PRM-2026-0137", "ps-rania");
    expect(v).toMatchObject({ canClose: true, note: null, stageLabel: "Review", fastForward: null });
    expect(v?.acting).toMatchObject({ personId: "ps-rania", self: true });
  });

  it("Summer Chill at principal acceptance: says why it cannot close yet; after the acceptance it can, and after closing it is completed", async () => {
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    const waiting = reviewCloseView(svc.debugWorld(), SC, "ps-rania");
    expect(waiting?.note).toBe("Principal acceptance: Close review is enabled once the activity reaches Review (after the principal accepts).");
    // D61: Act 4 skipped, the presenter may record the acceptance for the principal of record.
    expect(waiting?.fastForward).toEqual({ personId: "ps-daniel", personName: "Daniel Brooks", principalName: "Halden Beverages", label: "Accept as Halden (fast-forward, recorded)" });
    await svc.tradeActivities.principalAccept(SC, { byPersonId: "ps-daniel" });
    expect(reviewCloseView(svc.debugWorld(), SC, "ps-rania")).toMatchObject({ canClose: true, fastForward: null });
    await svc.tradeActivities.closeReview(SC, { byPersonId: "ps-rania" });
    expect(reviewCloseView(svc.debugWorld(), SC, "ps-rania")?.note).toMatch(/^Review closed on .+ by Rania Aziz: the activity is completed\.$/);
  });

  it("an activity that needs no review shows nothing", () => {
    expect(reviewCloseView(freshServices().debugWorld(), "PRM-2026-0145", "ps-rania")).toBeNull();
  });
});
