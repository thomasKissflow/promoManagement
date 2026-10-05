import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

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
