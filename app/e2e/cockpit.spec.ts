import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

const OVERNIGHT = "Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the cockpit shows the pilot metrics, overnight agent work and every panel from records", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/executive/cockpit");
  await expect(page.getByRole("heading", { level: 1, name: "Cockpit" })).toBeVisible();
  for (const title of ["Pilot metrics", "Overnight agent work", "Over-claimed by retailer, last 90 days", "Top exceptions by value at risk", "Trade spend, planned to recovered", "Leakage caught per month", "Envelope burn by brand owner", "Return by mechanic"]) {
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  }
  for (const label of ["Claim validation cycle", "Spend with evidence", "Caught before payment", "Reviewed before next cycle"]) await expect(page.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByText(OVERNIGHT)).toBeVisible();
  await expect(page.getByText(/incremental cases per AED 1,000/)).toBeVisible();
  await expect(page.getByText("DN-PG-2291-L4")).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard: the top over-claim opens the Summer Chill deduction", async ({ page }) => {
  await page.goto("/?as=executive#/executive/cockpit");
  const palmgate = page.getByRole("list", { name: "Over-claimed by retailer, last 90 days" }).getByRole("link", { name: /Palmgate Hypermarkets/ });
  await palmgate.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/executive\/money-trail\/DN-PG-2291$/);
});

for (const width of [1280, 390]) {
  test(`the cockpit fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=executive#/executive/cockpit");
    await expect(page.getByText(OVERNIGHT)).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}
