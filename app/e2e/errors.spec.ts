import { expect, test } from "@playwright/test";

test("a screen that throws shows the designed error state, not a blank page", async ({ page }) => {
  await page.goto("/#/dev/throw");
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert.getByText("This page hit a problem")).toBeVisible();
  await expect(alert.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("dev routes are hidden from real users", async ({ page }) => {
  await page.goto("/?dev=0#/dev/gallery");
  await expect(page.getByText("That page doesn't exist")).toBeVisible();
});
