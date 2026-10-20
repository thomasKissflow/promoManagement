import { expect, test } from "@playwright/test";
import { goTo, guideBar, guideDock, guidePanel, guideSheet, showAllSteps } from "./guided";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { fastForwardDemoClock, raiseAct2Disputes } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

const FITS = { overflowing: [], mainOverflows: false };

test("at 1280 the full guide docks beside the page without covering it, folds into a bar under the page, and Go, Next, Previous and the keys move role and page", async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?as=executive#/executive/cockpit");
  const button = page.getByRole("button", { name: "Guided demo", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect(guidePanel(page)).toHaveCount(0);
  await button.click();
  const dock = guideDock(page);
  await expect(dock).toBeVisible();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(dock).toContainText("Step 1 of 23");
  await expect(dock.locator("[aria-current=step]")).toContainText("Executive · Hessa Al Suwaidi");
  await expect(dock.locator("[aria-current=step]")).toContainText("You are here");
  await expect(dock).toContainText("Shows: Control over the whole trade spend in one screen; agents doing the work while people slept.");

  // Docked, not floating: the page ends where the guide starts, and the rail folds to keep the page wide.
  const main = await page.locator("main").boundingBox();
  const side = await dock.boundingBox();
  expect(main !== null && side !== null && main.x + main.width <= side.x + 1).toBe(true);
  // The rail animates its width, so wait for it to land.
  const railWidth = async () => Math.round((await page.getByRole("navigation", { name: "Main" }).boundingBox())?.width ?? 0);
  await expect.poll(railWidth).toBe(64);
  expect(await expectFits(page)).toEqual(FITS);

  // Any step's talking point opens in place without leaving the page.
  await dock.getByRole("listitem").filter({ hasText: "Reviews · PRM-2026-0142" }).getByRole("button", { name: "Talking point" }).click();
  await expect(dock).toContainText("Display returned 21.35 incremental cases per AED 1,000 against 15.97 for price-off");
  await expect(page).toHaveURL(/#\/executive\/cockpit$/);

  // Folded, the bar sits under the page at full width, with the step, where it landed and the talking point.
  await dock.getByRole("button", { name: "Fold into the bar" }).click();
  const bar = guideBar(page);
  await expect(dock).toHaveCount(0);
  await expect(bar).toContainText("Act 1 · Where's the money?");
  await expect(bar).toContainText("Step 1 of 23 · Executive · Hessa Al Suwaidi · Cockpit");
  await expect(bar).toContainText("The four pilot metrics live from records");
  const page1 = await page.locator("main").boundingBox();
  const barBox = await bar.boundingBox();
  expect(page1 !== null && barBox !== null && page1.y + page1.height <= barBox.y + 1 && Math.round(barBox.y + barBox.height) === 800).toBe(true);
  // Unpinned (the default), the rail rests as icons and opens over the page only on hover.
  await expect.poll(railWidth).toBe(64);
  expect(await expectFits(page)).toEqual(FITS);

  // Next and Previous switch role and page; so do ] and [.
  await bar.getByRole("button", { name: "Next: Act 2 · Mariam's deduction" }).click();
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);
  await expect(bar).toContainText("Step 2 of 23 · Claims Analyst · Mariam Saleh · Deductions · DN-PG-2291");
  await expect(page.getByRole("button", { name: /Viewing as .*Claims Analyst/ })).toBeVisible();
  await page.keyboard.press("]");
  await expect(page).toHaveURL(/#\/claims\/finance-review\/PRM-2026-0142$/);
  await expect(bar).toContainText("Step 3 of 23 · Claims Analyst · Mariam Saleh · Finance review · PRM-2026-0142");
  await page.keyboard.press("[");
  await expect(page).toHaveURL(/#\/claims\/inbox\/DN-PG-2291$/);

  // The presenter notes for Acts 8 and 9 ride in the bar with the talking point.
  await goTo(page, "Act 8 · Stock readiness", /#\/retail\/readiness\/PRM-2027-0007$/);
  await expect(guidePanel(page)).toHaveCount(0);
  await expect(bar).toContainText("Presenter note: The receipt form starts at the confirmed cases: type 1,176 at Palmgate Deira to show the 24-case shortfall.");
  await showAllSteps(page);
  await expect(dock.locator("[aria-current=step]")).toContainText("Presenter note: The receipt form starts at the confirmed cases");
  await goTo(page, "Act 9 · Joel at the shelf", /#\/field\/today$/);
  // On the seed Ramadan is not approved yet, so Act 9's Go lands on Today without moving the clock, and says why.
  await expect(bar.getByRole("status")).toHaveText("Ramadan Hydration 2027 is not approved yet, so the clock did not move. Walk Acts 6 to 8 first.");
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveCount(0);
  await showAllSteps(page);
  await expect(dock.locator("[aria-current=step]")).toContainText('Presenter note: In a demo room keep the demo location: do not press "Use this phone\'s location".');

  // Side trips, off the story path, including the presenter's demo data page (the guide stays with it).
  await goTo(page, "The agent console", /#\/admin\/agents$/);
  await expect(bar).toContainText("Side trip 1 of 26");
  await goTo(page, "Demo data", /#\/dev\/data$/);
  await expect(page.getByRole("table", { name: "Records per entity" })).toBeVisible();
  await expect(bar).toContainText("Side trip 26 of 26");

  // G hides and shows the guide, which remembers its place across a reload.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("g");
  await expect(bar).toHaveCount(0);
  await page.keyboard.press("g");
  await expect(dock).toContainText("Side trip 26 of 26");
  await page.reload();
  await expect(guideDock(page)).toContainText("Side trip 26 of 26");
  expect(errors).toEqual([]);
});

test("at 390 the guide is a bottom sheet over a bar under the page, and never covers the phone's own navigation", async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=field#/field/today");
  await page.getByRole("button", { name: "Guided demo", exact: true }).click();
  const sheet = guideSheet(page);
  await expect(sheet).toContainText("Storyline · 23 steps");
  await expect(sheet).toContainText("Side trips for questions · 26");
  expect(await expectFits(page)).toEqual(FITS);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const bar = guideBar(page);
  await expect(bar).toContainText("Act 1 · Where's the money?");
  await expect(bar).toContainText("Step 1 of 23 · Executive");
  const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  const barBox = await bar.boundingBox();
  expect(nav !== null && barBox !== null && nav.y + nav.height <= barBox.y + 1 && Math.round(barBox.y + barBox.height) === 844).toBe(true);
  expect(await expectFits(page)).toEqual(FITS);

  // Go from the sheet switches role and page, and folds the sheet away.
  await goTo(page, "Act 3 · Faisal replies", /#\/retail\/desk$/);
  await expect(sheet).toHaveCount(0);
  await expect(bar).toContainText("Act 3 · Faisal replies");
  expect(await expectFits(page)).toEqual(FITS);
  await bar.getByRole("button", { name: "Next: Act 3 · Mariam resolves" }).click();
  await expect(page).toHaveURL(/#\/claims\/disputes\/DSP-2026-031$/);
  await bar.getByRole("button", { name: "Close the guided demo" }).click();
  await expect(bar).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Reset demo, from the guide: a dirtied demo (a dispute sent, the clock moved, the guide at Act 5) goes back to the seed and Act 1", async ({ page }) => {
  const errors = trackErrors(page);
  // Dirty the state first: send Act 2's dispute and fast-forward the clock.
  await raiseAct2Disputes(page);
  await expect(page.getByRole("region", { name: "Claim position" }).getByText("AED 58,800", { exact: true })).toBeVisible();
  await fastForwardDemoClock(page, 3 * 86_400_000);
  await expect(page.getByRole("status", { name: "Demo clock" })).toBeVisible();
  await page.keyboard.press("g");
  await goTo(page, "Act 5 · Was the lift real?", /#\/trade\/reviews\/PRM-2026-0142$/);
  await expect(guideBar(page)).toContainText("Step 12 of 23");
  await page.goto("/?as=claims#/claims/disputes");
  await expect(page.getByRole("region", { name: "With retailer", exact: true }).getByText("DSP-2026-031")).toBeVisible();

  // Cancel changes nothing.
  await showAllSteps(page);
  const guide = guidePanel(page);
  await guide.getByRole("button", { name: "Reset demo…" }).click();
  await guide.getByRole("region", { name: "Reset the demo?" }).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("region", { name: "With retailer", exact: true }).getByText("DSP-2026-031")).toBeVisible();

  // Reset: the data, the clock and the guide's place, then Act 1.
  await guide.getByRole("button", { name: "Reset demo…" }).click();
  await guide.getByRole("region", { name: "Reset the demo?" }).getByRole("button", { name: "Reset demo" }).click();
  await expect(page).toHaveURL(/#\/executive\/cockpit$/);
  await expect(guide.getByRole("status")).toHaveText("Demo reset: the starting data is back, the clock is on real time and the guide is at Act 1.");
  await expect(guide).toContainText("Step 1 of 23");
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveCount(0);

  // The seed values are back, and stay back after a reload.
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("button", { name: "Draft dispute · AED 58,800" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Evidence gate · line 4" }).getByText("AED 36,000 held for 3 stores")).toBeVisible();
  await page.goto("/?as=claims#/claims/disputes");
  await expect(page.getByRole("region", { name: "With retailer", exact: true }).getByText("DSP-2026-027")).toBeVisible();
  await expect(page.locator("main").getByText("DSP-2026-031")).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Demo clock" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the guide warns when the demo world has drifted more than 21 days from its design date", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-30T09:00:00+04:00"));
  await page.goto("/?as=executive#/executive/cockpit");
  await page.keyboard.press("g");
  await expect(guideDock(page)).toContainText("Re-anchor");
  await expect(guideDock(page)).toContainText("The demo world is 36 days from its design date; re-anchor DEMO_DESIGN_NOW before a demo.");
});

test("a real user never sees the guide, its button or its key", async ({ page }) => {
  await page.goto("/?dev=0#/executive/cockpit");
  await expect(page.getByRole("heading", { level: 1, name: "Cockpit" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guided demo", exact: true })).toHaveCount(0);
  await page.keyboard.press("g");
  await expect(guideDock(page)).toHaveCount(0);
});
