import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

// Admin › Configuration › Approver directory (rebase T1.4, design v2 §3.3): "who would approve this?" runs the routing
// engine submit will use from Phase 2, explains its choice, shows a gap before anyone submits, and follows directory edits, delegation
// windows and the preset's no-match rule.
test.beforeEach(async ({ page }) => atDesignInstant(page));

async function openDirectory(page: Page): Promise<void> {
  await page.goto("/?as=admin#/admin/configuration?tab=directory");
  await expect(page.getByRole("heading", { level: 1, name: "Configuration", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Who would approve this?" })).toBeVisible();
}

const result = (page: Page) => page.getByRole("region", { name: "Routing result" });
const level = (page: Page, n: number) => result(page).getByRole("list", { name: "Levels" }).getByRole("listitem").filter({ hasText: `Level ${n}` }).first();
const sample = (page: Page) => page.getByRole("form", { name: "Sample item" });

test("explains each level by name for the default sample, and opens the reasoning", async ({ page }) => {
  const errors = trackErrors(page);
  await openDirectory(page);
  await expect(result(page)).toContainText("Routes");
  await expect(result(page)).toContainText("Governed preset");
  await expect(level(page, 1)).toContainText("Pending Key Account Lead approval");
  await expect(level(page, 1)).toContainText("Yousef Karim");
  await expect(level(page, 1)).toContainText("If overdue: Khalid Nasser");
  await expect(level(page, 2)).toContainText("Grace Mathew");
  await expect(level(page, 3)).toContainText("Salma Rashed");
  await expect(level(page, 4)).toContainText("Off");
  await level(page, 1).getByText("Why").click();
  await expect(level(page, 1)).toContainText("Level 1 · Key Account Lead: Yousef Karim (DIR-04, 2 scope matches, priority 100).");
  await expect(page.getByRole("region", { name: "Directory checks" })).toContainText("Coverage gaps9");
  expect(errors).toEqual([]);
});

test("shows the Central gap before submit, then closes it with a new directory row", async ({ page }) => {
  const errors = trackErrors(page);
  await openDirectory(page);
  const form = sample(page);
  await form.getByLabel("Principal", { exact: true }).selectOption("pr-halden");
  await form.getByLabel("Customer account").selectOption("");
  await form.getByLabel("Sales unit").selectOption("su-central");
  await form.getByLabel("Customer group").selectOption("e_commerce");
  await form.getByLabel("Principal co-funding").fill("40");
  await form.getByLabel("Amount").fill("80000");
  await expect(result(page)).toContainText("Blocked under these rules");
  await expect(result(page).getByRole("list", { name: "Why these rules would block submit" })).toHaveText("Key Account Lead for Central: no directory row matches. Submit is blocked.");
  await expect(level(page, 1)).toContainText("Blocked");
  // Co-funding below 100%: level 4 is required too.
  await expect(level(page, 4)).toContainText("Tariq Al Mansoori");
  const coverage = page.getByRole("region", { name: "Coverage report" });
  await expect(coverage).toContainText("9 gaps");
  await expect(coverage.getByRole("list", { name: "Coverage gaps" })).toContainText("Key Account Lead for Central: no directory row matches");

  // Add Meera as Central's key account lead for every customer group.
  const directory = page.getByRole("region", { name: "Approver directory" });
  await directory.getByRole("button", { name: "Add row" }).click();
  const dialog = page.getByRole("dialog", { name: "New directory row" });
  await dialog.getByLabel("Person").selectOption("ps-meera");
  await dialog.getByLabel("Sales unit").selectOption("su-central");
  await expect(dialog.getByLabel("Directory key")).toHaveValue("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(directory).toContainText("Saved to the demo data");
  await expect(directory.getByRole("row", { name: /DIR-22/ })).toContainText("Meera Iyer");

  await expect(result(page)).toContainText("Routes");
  await expect(level(page, 1)).toContainText("Meera Iyer");
  await expect(coverage).toContainText("No gaps");
  await expect(page.getByRole("region", { name: "Directory checks" })).toContainText("Coverage gaps0");
  expect(errors).toEqual([]);
});

test("a cover shows inside its dates, and a duplicate row is refused before save", async ({ page }) => {
  await openDirectory(page);
  const form = sample(page);
  await form.getByLabel("Principal", { exact: true }).selectOption("pr-halden");
  await form.getByLabel("Customer account").selectOption("rp-palmgate");
  await expect(level(page, 3)).toContainText("Nadia Khoury");
  await form.getByLabel("Route as of").fill("2026-10-15");
  await expect(level(page, 3)).toContainText("Salma Rashed");
  await expect(level(page, 3)).toContainText("covering for Nadia Khoury");
  await form.getByLabel("Route as of").fill("2026-10-23");
  await expect(level(page, 3)).not.toContainText("covering for");

  // The same position, scope and person as DIR-02 is an error: the save button stays disabled.
  await page.getByRole("region", { name: "Approver directory" }).getByRole("button", { name: "Add row" }).click();
  const dialog = page.getByRole("dialog", { name: "New directory row" });
  await dialog.getByLabel("Person").selectOption("ps-yousef");
  await dialog.getByLabel("Sales unit").selectOption("su-north");
  await expect(dialog.getByRole("list", { name: "Checks on this row" })).toContainText("repeats DIR-02");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  // A different priority for someone else in the same scope only warns: shadowed, never wins.
  await dialog.getByLabel("Person").selectOption("ps-meera");
  await dialog.getByText("Advanced").click();
  await dialog.getByLabel("Priority").fill("150");
  await expect(dialog.getByRole("list", { name: "Checks on this row" })).toContainText("shadowed by DIR-02");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("under the Reference preset the same gap is skipped with a warning instead of blocking", async ({ page }) => {
  await page.goto("/?as=admin#/admin/configuration");
  await page.getByRole("radio", { name: "Reference", exact: true }).click();
  await page.getByRole("button", { name: "Switch to Reference" }).click();
  await expect(page.getByRole("main").getByText("Reference preset", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Approver directory" }).click();
  const form = sample(page);
  await form.getByLabel("Principal", { exact: true }).selectOption("pr-halden");
  await form.getByLabel("Customer account").selectOption("");
  await form.getByLabel("Sales unit").selectOption("su-central");
  await form.getByLabel("Customer group").selectOption("e_commerce");
  await expect(result(page)).toContainText("Routes");
  await expect(result(page)).toContainText("Reference preset");
  await expect(level(page, 1)).toContainText("Skipped");
  await level(page, 1).getByText("Why").click();
  await expect(level(page, 1)).toContainText("If found: level skipped.");
});
