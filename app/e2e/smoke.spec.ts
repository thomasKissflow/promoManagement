import { expect, test } from "@playwright/test";
import { ROLE_ORDER, ROLES } from "../src/app/roles";
import { trackErrors } from "./helpers";

for (const key of ROLE_ORDER) {
  const meta = ROLES[key];
  const landing = meta.nav.find((p) => p.slug === meta.landing);
  test(`${meta.label} lands on ${landing?.label ?? meta.landing}`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`/?as=${key}#/`);
    await expect(page).toHaveURL(new RegExp(`#/${key}/${meta.landing}$`));
    await expect(page.locator("#boot")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: landing?.label ?? "" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("the presenter can switch role from the rail", async ({ page }) => {
  await page.goto("/?as=executive#/");
  await page.getByRole("button", { name: /Viewing as/ }).click();
  await page.getByRole("menuitem", { name: /Claims Analyst/ }).click();
  await expect(page).toHaveURL(/#\/claims\/desk$/);
});

test("⌘K opens the palette and navigates", async ({ page }) => {
  await page.goto("/?as=claims#/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search pages and roles" }).or(page.getByLabel("Search pages and roles")).fill("disputes");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/disputes$/);
});

test("Ask opens a docked panel with the copilot's suggested questions and says honestly when AI is off", async ({ page }) => {
  await page.goto("/?as=executive#/");
  await page.getByRole("button", { name: "Ask" }).click();
  const panel = page.getByRole("complementary", { name: "Ask" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("list", { name: "Suggested questions" }).getByRole("button", { name: "Which retailer over-claimed most this quarter?" })).toBeVisible();
  await expect(panel.getByText("AI is off: AI calls are stubbed in this test run.")).toBeVisible();
});

test("the skip link moves focus to the content without changing the route", async ({ page }) => {
  await page.goto("/?as=claims#/");
  await expect(page).toHaveURL(/#\/claims\/desk$/);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/claims\/desk$/);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("main");
});
