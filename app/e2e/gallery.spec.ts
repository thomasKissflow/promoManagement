import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

const SECTIONS = ["Buttons", "Status chips", "Panel and table", "Tabs", "Loading and empty states", "Proof ring", "Envelope bar", "Lifecycle strip", "Instrument rows", "Match rows", "Evidence tiles", "AI cards", "Charts", "Actor chips"];

test("the gallery renders every section in light and dark", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/#/dev/gallery");
  for (const s of SECTIONS) await expect(page.getByRole("heading", { level: 2, name: s })).toBeVisible();
  const toggle = page.getByRole("button", { name: /^Theme:/ });
  for (let i = 0; i < 3 && (await page.locator("html").getAttribute("data-theme")) !== "dark"; i++) await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const s of SECTIONS) await expect(page.getByRole("heading", { level: 2, name: s })).toBeVisible();
  expect(errors).toEqual([]);
});

test("clickable table rows form a grid: labelled, selected state, arrow keys move between rows", async ({ page }) => {
  await page.goto("/#/dev/gallery");
  const grid = page.getByRole("grid", { name: "Promotions" });
  const first = grid.getByRole("row", { name: "Open PRM-2026-0142" });
  await expect(first).toHaveAttribute("aria-selected", "true");
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(grid.getByRole("row", { name: "Open PRM-2027-0007" })).toBeFocused();
  await expect(page.getByText("Illustrative").first()).toBeVisible();
});
