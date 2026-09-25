import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("a record URL opens inside its role shell with an honest placeholder", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/finance/envelopes/env-hal-fy27h1");
  await expect(page.getByRole("heading", { level: 1, name: "Envelopes" })).toBeVisible();
  await expect(page.getByText("Record env-hal-fy27h1 opens here in a later Phase 2 plan")).toBeVisible();
  await page.getByRole("link", { name: "Back to Envelopes" }).click();
  await expect(page).toHaveURL(/#\/finance\/envelopes$/);
  expect(errors).toEqual([]);
});
