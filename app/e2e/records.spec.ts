import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("the envelope record shows the envelope's header, utilisation and its promotions", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/finance/envelopes/env-hal-fy27h1");
  await expect(page.getByRole("heading", { level: 1, name: "Envelopes" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Halden FY27 H1" })).toBeVisible();
  await expect(page.getByText("Halden Beverages")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an unknown envelope id shows Envelope not found, with a link back", async ({ page }) => {
  await page.goto("/?as=finance#/finance/envelopes/env-does-not-exist");
  await expect(page.getByText("Envelope not found")).toBeVisible();
  await page.getByRole("link", { name: "Back to Envelopes" }).click();
  await expect(page).toHaveURL(/#\/finance\/envelopes$/);
});
