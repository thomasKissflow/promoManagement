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

test("the rail rests as icons, opens over the page on hover, and stays open when pinned", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?as=executive#/executive/cockpit");
  const rail = page.getByRole("navigation", { name: "Main" });
  const width = async () => Math.round((await rail.boundingBox())?.width ?? 0);
  const mainX = async () => Math.round((await page.locator("main").boundingBox())?.x ?? 0);
  await expect.poll(width).toBe(64);
  await page.mouse.move(30, 300);
  await expect.poll(width).toBe(232);
  expect(await mainX()).toBe(64); // over the page, not pushing it
  await page.mouse.move(700, 300);
  await expect.poll(width).toBe(64);
  await page.mouse.move(30, 300);
  await page.getByRole("button", { name: "Pin navigation open" }).click();
  await page.mouse.move(700, 300);
  await expect.poll(mainX).toBe(232);
  await page.getByRole("button", { name: /Unpin navigation/ }).click();
});
