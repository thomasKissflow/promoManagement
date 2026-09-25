import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("a record URL opens inside its role shell with an honest placeholder", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/finance/approvals/PRM-2027-0007");
  await expect(page.getByRole("heading", { level: 1, name: "Approvals" })).toBeVisible();
  await expect(page.getByText("Record PRM-2027-0007 opens here in a later Phase 2 plan")).toBeVisible();
  await page.getByRole("link", { name: "Back to Approvals" }).click();
  await expect(page).toHaveURL(/#\/finance\/approvals$/);
  expect(errors).toEqual([]);
});
