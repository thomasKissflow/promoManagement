import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Act 1 · Where's the money? Hessa's cockpit, the overnight agents and the drill to Palmgate's deduction", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=executive#/");
  await expect(page).toHaveURL(/#\/executive\/cockpit$/);
  // The four deck metrics, live from records.
  const metrics = page.getByRole("region", { name: "Pilot metrics" });
  for (const label of ["Claim validation cycle", "Spend with evidence", "Caught before payment", "Reviewed before next cycle"]) await expect(metrics.getByText(label, { exact: true })).toBeVisible();
  // Below them: envelope burn by brand owner, leakage, ROI by mechanic.
  await expect(page.getByRole("region", { name: "Envelope burn by brand owner" }).getByRole("region", { name: "Halden Beverages" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Leakage caught per month" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Return by mechanic" }).getByText(/incremental cases per AED 1,000/)).toBeVisible();
  // The overnight agent strip, word for word.
  await expect(page.getByText("Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue")).toBeVisible();
  // "Which retailer over-claimed most?" Palmgate, drilling to its Summer Chill deduction.
  const overClaims = page.getByRole("list", { name: "Over-claimed by retailer, last 90 days" });
  await expect(overClaims.getByRole("listitem").first()).toContainText("Palmgate Hypermarkets");
  await overClaims.getByRole("link", { name: /Palmgate Hypermarkets/ }).click();
  await expect(page).toHaveURL(/#\/executive\/money-trail\/DN-PG-2291$/);
  await expect(page.getByRole("heading", { level: 2, name: /DN-PG-2291 · Palmgate Hypermarkets/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Claim position" })).toContainText("AED 468,200");
  await expect(page.getByRole("link", { name: "Summer Chill" })).toBeVisible();
  expect(errors).toEqual([]);
});
