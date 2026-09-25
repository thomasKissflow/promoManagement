// The presenter's guided demo (2F), as the storyline and guided specs drive it.
import { expect, type Locator, type Page } from "@playwright/test";

/** The full guide: docked beside the app on a wide screen, a bottom sheet on a narrow one. */
export const guidePanel = (page: Page): Locator => page.getByRole("complementary", { name: "Guided demo" }).or(page.getByRole("dialog", { name: "Guided demo" }));
export const guideDock = (page: Page): Locator => page.getByRole("complementary", { name: "Guided demo" });
export const guideSheet = (page: Page): Locator => page.getByRole("dialog", { name: "Guided demo" });
/** The folded guide: the bar under the page, with the current step and Previous/Next. */
export const guideBar = (page: Page): Locator => page.getByRole("region", { name: "Guided demo" });

/** Opens the full guide from the bar, unless it is already open. */
export async function showAllSteps(page: Page): Promise<void> {
  if (await guidePanel(page).isVisible()) return;
  await guideBar(page).getByRole("button", { name: /^Show all steps/ }).click();
  await expect(guidePanel(page)).toBeVisible();
}

/** Presses a step's Go in the full guide and waits for the role and page it lands on. */
export async function goTo(page: Page, heading: string, url: RegExp): Promise<void> {
  await showAllSteps(page);
  await guidePanel(page).getByRole("button", { name: `Go to ${heading}`, exact: true }).click();
  await expect(page).toHaveURL(url);
}
