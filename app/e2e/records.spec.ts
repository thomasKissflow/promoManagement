import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("a record URL opens inside its role shell with an honest placeholder", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  await expect(page.getByText("Record DN-PG-2291 opens here in a later Phase 2 plan")).toBeVisible();
  await page.getByRole("link", { name: "Back to Inbox" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox$/);
  expect(errors).toEqual([]);
});
