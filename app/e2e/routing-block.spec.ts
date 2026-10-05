import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

async function openDirectory(page: Page): Promise<ReturnType<Page["getByRole"]>> {
  await page.goto("/?as=admin#/admin/configuration?tab=directory");
  const directory = page.getByRole("region", { name: "Approver directory" });
  await expect(directory.getByRole("row", { name: /DIR-01/ })).toBeVisible();
  return directory;
}

// Side trip · "No-match block alert; segregation-of-duties conflict" (design v2 §8.3, D33): routing runs at submit
// from the approval rules and the directory. When a required level finds nobody, Governed blocks the submit and alerts
// Admin (no silent skip); when the only candidate is the initiator, segregation of duties removes them and blocks too.
test("no directory row for a required level: the builder's live route shows the gap, the submit is blocked and Admin is alerted", async ({ page }) => {
  const errors = trackErrors(page);
  const directory = await openDirectory(page);
  await directory.getByRole("button", { name: "Retire DIR-01" }).click();
  const retire = page.getByRole("dialog", { name: "Retire DIR-01?" });
  await retire.getByLabel("Why?").fill("Farah moves to the West unit");
  await retire.getByRole("button", { name: "Retire" }).click();
  await expect(retire).toBeHidden();

  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=review");
  const review = page.getByRole("region", { name: "Step 6 of 6: Review & submit" });
  const blocked = review.getByRole("alert").filter({ hasText: "Routing blocks the submit" });
  await expect(blocked).toContainText("Key Account Lead for Central: no directory row matches. Submit is blocked.");
  await expect(review.getByRole("list", { name: "Approval route" }).getByRole("listitem").filter({ hasText: "Level 1" })).toContainText("No approver found");
  await expect(review.getByRole("list", { name: "Bounce checklist" }).getByRole("listitem").filter({ hasText: "Key Account Lead for Central: no directory row matches" })).toContainText("Blocking");
  await expect(page.getByRole("complementary", { name: "Plan summary" })).toContainText("Blocked");
  await expect(review.getByRole("button", { name: "Submit · AED 610,000" })).toBeDisabled();
  await review.getByRole("button", { name: "Alert Admin to the routing gap" }).click();
  await expect(review.getByRole("button", { name: "Alert Admin to the routing gap" })).toBeDisabled();

  // Admin sees the alert in its notices, from the notification rule "routing blocked".
  await page.goto("/?as=admin#/admin/configuration?tab=directory");
  await page.getByRole("button", { name: /^Notices: \d+/ }).click();
  await expect(page.getByRole("list", { name: "Notices" })).toContainText("Routing blocked: Ramadan Hydration 2027 (PRM-2027-0007)");
  await page.keyboard.press("Escape");

  // Bringing the row back closes the gap: the route names Farah again.
  await page.getByRole("region", { name: "Approver directory" }).getByText(/Show retired/).click();
  await page.getByRole("region", { name: "Approver directory" }).getByRole("button", { name: "Bring back DIR-01" }).click();
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=review");
  await expect(page.getByRole("list", { name: "Approval route" }).getByRole("listitem").filter({ hasText: "Level 1" })).toContainText("Farah Mansour · Key Account Lead");
  expect(errors).toEqual([]);
});

test("segregation of duties: when the only key account lead is the initiator, routing removes her and blocks the submit", async ({ page }) => {
  const errors = trackErrors(page);
  const directory = await openDirectory(page);
  await directory.getByRole("button", { name: "Edit DIR-01" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Person").selectOption("ps-rania");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=review");
  const review = page.getByRole("region", { name: "Step 6 of 6: Review & submit" });
  const row = review.getByRole("list", { name: "Bounce checklist" }).getByRole("listitem").filter({ hasText: "the only candidate, Rania Aziz" });
  await expect(row).toContainText("Blocking");
  await expect(row).toContainText("Segregation of duties");
  await expect(review.getByRole("alert").filter({ hasText: "Routing blocks the submit" })).toContainText("Rania Aziz");
  await expect(review.getByRole("button", { name: "Submit · AED 610,000" })).toBeDisabled();
  expect(errors).toEqual([]);
});
