import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { submitRamadan } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

// Act 7 · "Two keys, the right authority": Arjun approves the funds step with a note; 610K is above AED 500,000, so the
// matrix routes Ramadan Hydration 2027 to Tariq, who reads the rules verdict and the approval brief and approves.
test("Act 7 · Commercial Finance approves the funds step with a note, then the General Manager approves and the plan moves to publish", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await submitRamadan(page);

  // Funds control: the envelope Ramadan committed to, the Guardian's alert and the funds queue.
  await page.goto("/?as=finance#/finance/funds");
  const envelopes = page.getByRole("region", { name: "Envelopes by brand owner and period" });
  await expect(envelopes.getByRole("listitem", { name: "Halden FY27 H1, Jan to Jun 2027" })).toContainText("97% committed");
  const alert = page.getByRole("article", { name: "Guardian alert: Halden FY27 H1" });
  await expect(alert).toContainText("Move AED 40,000 from PRM-2026-0158-L12");
  await expect(alert).toContainText("95.4%");
  await expect(alert).toContainText("at the time of the run");
  await expect(alert).toContainText("AR-BG-PRM-2027-0007");
  await expect(alert).toContainText("Live check agrees");
  await alert.getByRole("link", { name: "Decide the funds step" }).click();
  await expect(page).toHaveURL(/#\/finance\/approvals\/PRM-2027-0007$/);

  // Approvals: AED 610,000, 97% of Halden FY27 H1, funds risk 51/100 medium with Palmgate's 18%, and the route.
  const decision = page.getByRole("region", { name: "Funds decision: Ramadan Hydration 2027" });
  await expect(decision).toContainText("AED 610,000");
  await expect(decision).toContainText("97% of Halden FY27 H1");
  const risk = decision.getByRole("region", { name: "Funds risk" });
  await expect(risk.getByLabel("Funds risk 51 out of 100, medium")).toBeVisible();
  await expect(risk).toContainText("Medium");
  await expect(risk).toContainText("Palmgate requests have historically run 18% above what was approved");
  await expect(risk.getByRole("list", { name: "What makes up the score" })).toContainText("Request inflation");
  await expect(decision).toContainText("Goes to the General Manager next: above AED 500,000");
  await decision.getByRole("radio", { name: /Approve with note/ }).check();
  await decision.getByRole("button", { name: "Start from the facts" }).click();
  await expect(decision.getByLabel(/^Note/)).toHaveValue(/Move AED 40,000 from PRM-2026-0158-L12/);
  await decision.getByRole("button", { name: "Approve with note · AED 610,000" }).click();
  const decided = decision.getByRole("region", { name: "Decision recorded" });
  await expect(decided).toContainText("Funds approved · now with Tariq Al Mansoori, General Manager");
  await expect(decided.getByText(/Saved to the demo data/)).toBeVisible();
  await expect(decision.getByRole("list", { name: "Approval trail" })).toContainText("Funds step · Approved with note");
  await expect(page.getByRole("list", { name: "Awaiting your funds approval" })).not.toContainText("Ramadan Hydration 2027");

  // Decisions: the General Manager's queue, the rules verdict and the approval brief (preview).
  await page.goto("/?as=approver#/approver/decisions");
  const mine = page.getByRole("region", { name: "Awaiting you" });
  await expect(mine.getByRole("link", { name: /Ramadan Hydration 2027/ })).toContainText("Above AED 500K");
  const brief = page.getByRole("region", { name: "Approval brief: Ramadan Hydration 2027" });
  await expect(brief.getByRole("region", { name: "Rules verdict" })).toContainText("Approve with note");
  await expect(brief.getByRole("region", { name: "Rules verdict" })).toContainText("Palmgate requests have historically run 18% above what was approved");
  const ai = brief.getByRole("region", { name: "AI + rules: Approval brief" });
  await expect(ai).toContainText("AI not used: AI calls are stubbed in this test run");
  await expect(ai).toContainText("not model output");
  await expect(ai).toContainText("Rules: Approve with note");
  await expect(ai).toContainText("Approve with note: record the AED 40,000 reallocation");
  await expect(brief.getByRole("region", { name: "The facts" })).toContainText("Approved with note by Arjun Menon");
  await brief.getByRole("radio", { name: /^Approve The plan/ }).check();
  await brief.getByRole("button", { name: "Approve · AED 610,000" }).click();
  const done = brief.getByRole("region", { name: "Decision recorded" });
  await expect(done).toContainText("Approved · the plan is locked and now at Publish");
  await expect(done.getByText(/Saved to the demo data/)).toBeVisible();
  await expect(brief.getByRole("list", { name: "Approval trail" })).toContainText("Authority step · Approved");
  await expect(brief.getByRole("list", { name: "Promotion lifecycle" })).toContainText("Publish: current stage");
  await expect(mine).toContainText("Nothing waits on your authority right now");

  // Trade Marketing sees the same promotion at publish.
  await page.goto("/?as=trade#/trade/promotions/PRM-2027-0007");
  await expect(page.getByRole("list", { name: "Promotion lifecycle" })).toContainText("Publish: current stage");
  expect(errors).toEqual([]);
});

test("jumping straight to Act 7, the queues are not empty: two plans wait on the funds step and three are coming to the General Manager", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/finance/approvals");
  await expect(page.getByRole("list", { name: "Awaiting your funds approval" }).getByRole("link")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Funds decision: Summer Prep Water" })).toContainText("Goes to the Head of Sales next");
  await page.goto("/?as=approver#/approver/decisions");
  await expect(page.getByRole("region", { name: "Coming to you" }).getByRole("link")).toHaveCount(3);
  await expect(page.getByRole("region", { name: "Routed to the Head of Sales" }).getByRole("link")).toHaveCount(2);
  const brief = page.getByRole("region", { name: "Approval brief: Ramadan Hydration 2027" });
  await expect(brief.getByRole("region", { name: "Rules verdict" })).toContainText("Hold");
  await expect(brief).toContainText("Rania Aziz is still building this plan");
  await page.goto("/?as=finance#/finance/funds");
  await expect(page.getByRole("article", { name: "Guardian alert: Halden FY27 H1" })).toContainText("Reaches your funds step when Rania Aziz submits it");
  expect(errors).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`Funds control, Approvals, Decisions and their promotion records fit a ${width}px screen`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/?as=finance#/finance/funds", "/?as=finance#/finance/approvals/PRM-2026-0170", "/?as=approver#/approver/decisions", "/?as=approver#/approver/decisions/PRM-2026-0166", "/?as=finance#/finance/funds/PRM-2026-0158", "/?as=approver#/approver/portfolio/PRM-2027-0007"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
      expect({ path, ...(await expectFits(page)) }).toEqual({ path, overflowing: [], mainOverflows: false });
    }
    expect(errors).toEqual([]);
  });
}
