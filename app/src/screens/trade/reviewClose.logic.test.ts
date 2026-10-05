import { describe, expect, it } from "vitest";
import { freshServices, SC, toPrincipalAcceptance } from "../shared/flows.testkit";
import { reviewCloseView } from "./reviewClose.logic";

describe("reviewCloseView · Close review only at ACT.REVIEW (D61)", () => {
  it("0137 waits at Review on the seed: Close review as the initiator", () => {
    const v = reviewCloseView(freshServices().debugWorld(), "PRM-2026-0137", "ps-rania");
    expect(v).toMatchObject({ canClose: true, note: null, stageLabel: "Review" });
    expect(v?.acting).toMatchObject({ personId: "ps-rania", self: true });
  });

  it("Summer Chill at principal acceptance: says why it cannot close yet; after the acceptance it can, and after closing it is completed", async () => {
    const svc = freshServices();
    await toPrincipalAcceptance(svc);
    expect(reviewCloseView(svc.debugWorld(), SC, "ps-rania")?.note).toBe("At Principal acceptance: Close review is enabled once the activity reaches Review (after the principal accepts).");
    await svc.tradeActivities.principalAccept(SC, { byPersonId: "ps-daniel" });
    expect(reviewCloseView(svc.debugWorld(), SC, "ps-rania")?.canClose).toBe(true);
    await svc.tradeActivities.closeReview(SC, { byPersonId: "ps-rania" });
    expect(reviewCloseView(svc.debugWorld(), SC, "ps-rania")?.note).toMatch(/^Review closed on .+ by Rania Aziz: the activity is completed\.$/);
  });

  it("an activity that needs no review shows nothing", () => {
    expect(reviewCloseView(freshServices().debugWorld(), "PRM-2026-0145", "ps-rania")).toBeNull();
  });
});
