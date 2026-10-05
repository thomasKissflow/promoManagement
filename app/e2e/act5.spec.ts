import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { act2OnTheSpine, replyAsRetailer, settleAsAnalyst } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

// Act 5 · "Was the lift real?" — Summer Chill's review, computed by the uplift engine, and the Next-Cycle Planner's draft.
test("Act 5 · Trade Marketing opens the workspace, reads Summer Chill's review and opens the next-cycle draft", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/");
  await expect(page).toHaveURL(/#\/trade\/workspace$/);
  await expect(page.getByRole("heading", { level: 1, name: "Workspace" })).toBeVisible();

  // Needs you: the agent draft with its stored run, the send-back, the principal dispute routed to the KAM.
  const draft = page.getByRole("article", { name: "Agent draft: Ramadan Hydration 2027" });
  await expect(draft).toContainText("Next-Cycle Planner");
  await expect(draft).toContainText("confidence 81% at the time of the run");
  await expect(draft).toContainText("97% of AED 2.4M");
  await expect(page.getByRole("region", { name: "Sent back" })).toContainText("Winter Festival Crisps");
  await expect(page.getByRole("region", { name: "Brand owner disputes routed to the KAM" })).toContainText("routed to Omar Haddad");
  await expect(page.getByRole("list", { name: "Promotions in market now" })).toContainText("12 of 14 stores verified; 1 price issue; 1 store not yet visited");

  // To the review.
  await draft.getByRole("link", { name: "Open the Summer Chill review" }).click();
  await expect(page).toHaveURL(/#\/trade\/reviews\/PRM-2026-0142$/);
  const figures = page.getByRole("region", { name: "Uplift figures" });
  for (const literal of ["+33.94%", "2,551.27", "Orange 1L, Mango 1L", "860.3", "7,610.96"]) await expect(figures).toContainText(literal);
  await expect(page.getByText("Display returned 21.35 incremental cases per AED 1,000; price-off 15.97.")).toBeVisible();
  await expect(page.getByRole("figure", { name: "Uplift decomposition in cases" })).toContainText("−2,551.27");
  await expect(page.getByRole("figure", { name: "Return on trade spend by mechanic" })).toContainText("−67.8%");
  const verdict = page.getByRole("region", { name: /AI \+ rules: Review verdict/ });
  await expect(verdict).toContainText("AI not used: AI calls are stubbed in this test run");
  await expect(verdict).toContainText("the lift was real but uneven");
  // On the activity spine (D61): Summer Chill is still in execution on the seed, so Close review says why it waits.
  await expect(page.getByRole("region", { name: "Review on the activity spine" })).toContainText("In execution: the review is closed after posting and principal acceptance.");

  // The rail's Reviews page lands on the same review.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reviews" }).click();
  await expect(page).toHaveURL(/#\/trade\/reviews$/);
  await expect(page.getByRole("region", { name: "Uplift figures" })).toContainText("7,610.96");

  // Rania opens the draft in the builder (Act 6 continues in act6.spec.ts).
  await page.getByRole("link", { name: "Open next-cycle draft" }).click();
  await expect(page).toHaveURL(/#\/trade\/new\/PRM-2027-0007$/);
  await expect(page.getByRole("heading", { level: 2, name: /Ramadan Hydration 2027 · PRM-2027-0007/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Builder steps" }).getByRole("link", { name: /^Activity/ })).toHaveAttribute("aria-current", "step");
  expect(errors).toEqual([]);
});

// Act 5 after Acts 2 and 3 with the optional Act 4 skipped (D61): Summer Chill waits at principal acceptance, the review
// content is there, and the presenter records Halden's acceptance (fast-forward, recorded) before closing the review,
// which completes the activity and keeps the next-cycle draft.
test("Act 5 · Act 4 skipped: Accept as Halden (fast-forward, recorded), then Close review completes Summer Chill (posted AED 444,200)", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await act2OnTheSpine(page);
  await replyAsRetailer(page);
  await settleAsAnalyst(page);
  await page.goto("/?as=trade#/trade/reviews/PRM-2026-0142");
  await expect(page.getByRole("region", { name: "Uplift figures" })).toContainText("7,610.96");
  const spine = page.getByRole("region", { name: "Review on the activity spine" });
  await expect(spine).toContainText("Principal acceptance: Close review is enabled once the activity reaches Review (after the principal accepts).");
  await expect(spine).toContainText("Recorded for Daniel Brooks, the principal of record at Halden Beverages: a real acceptance, made by the presenter on stage");
  await expect(spine.getByRole("button", { name: "Close review" })).toHaveCount(0);
  await spine.getByRole("button", { name: "Accept as Halden (fast-forward, recorded)" }).click();
  await spine.getByRole("button", { name: "Close review" }).click();
  await expect(spine).toContainText("Review closed: the activity is completed");
  await page.reload();
  await expect(page.getByRole("region", { name: "Review on the activity spine" })).toContainText(/Review closed on .+ by Rania Aziz: the activity is completed\./);
  await expect(page.getByRole("link", { name: "Open next-cycle draft" })).toBeVisible();
  // The principal's view: accepted, with the presenter's note on record, and the posted rounds behind it.
  await page.goto("/?as=principal#/principal/proof");
  const accepted = page.getByRole("list").filter({ hasText: "Summer Chill" }).first();
  await expect(accepted).toContainText("AED 444,200");
  await expect(accepted).toContainText("Completed");
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  expect(errors).toEqual([]);
});

test("the calendar flags overlaps by rule and opens a promotion's record", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/calendar");
  const open = page.getByRole("list", { name: "Live and upcoming overlap warnings" });
  await expect(open).toContainText("Cash & Carry Ramadan Bulk");
  await expect(open).toContainText("Halden Chill Apple 1.5L and 3 more SKUs are on promotion at Souqline Cash & Carry and Palmgate Hypermarkets at the same time for 30 days");
  await page.getByText("5 overlaps that have ended, for the record").click();
  await expect(page.getByRole("list", { name: "Ended overlaps" })).toContainText("Both promote snacks at Palmgate Hypermarkets for 22 days");
  await page.getByRole("button", { name: "By brand owner" }).click();
  await expect(page.getByRole("region", { name: /^Halden Beverages, \d+ promotions$/ })).toBeVisible();
  await page.getByRole("button", { name: "Later" }).click();
  await expect(page.getByRole("heading", { level: 2, name: /Oct 2026 to Jun 2027/ })).toBeVisible();
  await page.getByRole("link", { name: /^Ramadan Hydration 2027, 8 Feb to 9 Mar 2027/ }).click();
  await expect(page).toHaveURL(/#\/trade\/promotions\/PRM-2027-0007$/);
  expect(errors).toEqual([]);
});

for (const width of [1280, 390]) {
  for (const slug of ["workspace", "reviews", "calendar"]) {
    test(`trade ${slug} fits a ${width}px screen`, async ({ page }) => {
      const errors = trackErrors(page);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/?as=trade#/trade/${slug}`);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(page.locator('[role="status"]')).toHaveCount(0);
      expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
      expect(errors).toEqual([]);
    });
  }
}
