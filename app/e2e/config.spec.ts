import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

// Admin › Configuration (rebase T1.4, design v2 §3.1, §5): the preset switch with its diff, relabelling levels, the
// dirty-save policy timers, add / retire / bring back on a table, the posting preview, delegation checks, the change
// log, and Masters editable. Every save goes through the services with one activity entry; nothing is deleted.
test.beforeEach(async ({ page }) => atDesignInstant(page));

const AREAS = ["Approval rules", "Approver directory", "Delegation", "Stage map", "Activity types", "Notifications", "Finance mapping", "Policy timers", "Organisation", "Change log"];

async function open(page: Page, tab?: string): Promise<void> {
  await page.goto(`/?as=admin#/admin/configuration${tab === undefined ? "" : `?tab=${tab}`}`);
  await expect(page.getByRole("heading", { level: 1, name: "Configuration", exact: true })).toBeVisible();
  await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
}

test("every configuration area opens, deep-links by tab, and fits at 1280 and 390", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    for (const name of AREAS) {
      await page.getByRole("tab", { name }).click();
      await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel").locator("h2").first()).toBeVisible();
      await expect(page.locator('main [role="alert"]')).toHaveCount(0);
      expect({ width, area: name, ...(await expectFits(page)) }).toEqual({ width, area: name, overflowing: [], mainOverflows: false });
    }
  }
  await open(page, "finance");
  await expect(page.getByRole("tab", { name: "Finance mapping" })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});

test("the preset switcher shows what changes before switching, then switches with its controls", async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(page.getByRole("main").getByText("Governed preset", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "Lean", exact: true }).click();
  const diff = page.getByRole("region", { name: "What switching to Lean changes" });
  await expect(diff).toContainText("7 changes");
  await expect(diff.getByRole("row", { name: /Co-funded 60%, AED 250,000/ })).toContainText("L2 Required");
  await expect(diff.getByRole("row", { name: /Co-funded 60%, AED 250,000/ })).toContainText("Funds review");
  await expect(diff.getByRole("row", { name: /When no approver is found/ })).toContainText("Block submit");
  // Since Phase 2 trade activities route on these rules: the switch applies at the next submit (routing is frozen at submit).
  await expect(page.getByRole("main").getByRole("link", { name: "Authority matrix" })).toBeVisible();
  await expect(diff.getByText("Applies at the next submit")).toBeVisible();

  // Reference changes both controls too.
  await page.getByRole("radio", { name: "Reference", exact: true }).click();
  const ref = page.getByRole("region", { name: "What switching to Reference changes" });
  await expect(ref).toContainText("10 changes");
  await expect(ref.getByRole("row", { name: /When no approver is found/ })).toContainText("Skip the level");

  // Custom has no rules: switching is held until rules are copied in, which the rules panel offers.
  await page.getByRole("radio", { name: "Custom", exact: true }).click();
  await expect(page.getByRole("button", { name: "Switch to Custom" })).toBeDisabled();
  await expect(page.getByText("Custom has no active rules yet")).toBeVisible();
  await page.getByRole("group", { name: "Show the rules of" }).getByRole("button", { name: /Custom/ }).click();
  await page.getByLabel("Copy from").selectOption("governed");
  await page.getByRole("button", { name: "Copy 10 rules" }).click();
  await expect(page.getByRole("list", { name: "Custom rules" }).getByRole("listitem")).toHaveCount(10);
  await page.getByRole("button", { name: "Switch to Custom" }).click();
  await expect(page.getByRole("main").getByText("Custom preset", { exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Custom, active" })).toContainText("Active");

  // A rule edit: retire the funds-review rule of the custom copy, with a reason.
  const funds = page.getByRole("list", { name: "Custom rules" }).getByRole("listitem").filter({ hasText: "Funds review at 90% envelope use" });
  await funds.getByRole("button", { name: /^Retire/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Retire" })).toBeDisabled();
  await dialog.getByLabel("Why?").fill("No funds step in our custom policy");
  await dialog.getByRole("button", { name: "Retire" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("list", { name: "Custom rules" }).getByRole("listitem")).toHaveCount(9);
  await expect(page.getByText("Show retired (1)")).toBeVisible();

  await page.getByRole("tab", { name: "Change log" }).click();
  const log = page.getByRole("table", { name: "Configuration changes" });
  await expect(log.getByRole("row").nth(1)).toContainText("Retired approval rule Funds review at 90% envelope use after the plan");
  await expect(log.getByRole("row").nth(1)).toContainText("Why: No funds step in our custom policy");
  await expect(log).toContainText("Switched the approval preset to Custom");
  expect(errors).toEqual([]);
});

test("relabelling a level saves together and shows in the simulator", async ({ page }) => {
  await open(page, "stages");
  const label = page.getByLabel("Label for ACT.L1", { exact: true });
  await expect(label).toHaveValue("Pending Key Account Lead approval");
  await label.fill("Pending Area Lead approval");
  await page.getByLabel("Label for ACT.L2", { exact: true }).fill("");
  const bar = page.getByRole("group", { name: "Relabels" });
  await expect(bar).toContainText("2 unsaved relabels");
  await expect(bar.getByRole("button", { name: "Save relabels" })).toBeDisabled();
  await expect(bar).toContainText("A label cannot be blank.");
  await page.getByLabel("Label for ACT.L2", { exact: true }).fill("Pending Sales Manager approval");
  await expect(bar).toContainText("1 unsaved relabel");
  await bar.getByRole("button", { name: "Save relabels" }).click();
  await expect(bar).toContainText("Saved to the demo data");
  await expect(page.getByLabel("Label for ACT.L1", { exact: true })).toHaveValue("Pending Area Lead approval");

  await page.getByRole("tab", { name: "Approver directory" }).click();
  await expect(page.getByRole("region", { name: "Routing result" }).getByRole("list", { name: "Levels" })).toContainText("Pending Area Lead approval");
});

test("policy timers use a dirty save: edits survive a tab switch, are reviewed, then saved", async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, "policies");
  const days = page.getByLabel("Approval deadline per level");
  await expect(days).toHaveValue("3");
  await days.fill("5");
  await page.getByRole("switch", { name: "Allow cancelling after proof" }).click();
  await page.getByLabel("Proof grace after the end date").fill("2.5");
  const pending = page.getByRole("region", { name: "Unsaved policy changes" });
  await expect(pending).toContainText("2 unsaved changes, 1 to fix");
  await expect(pending.getByRole("button", { name: "Save 2 changes" })).toBeDisabled();
  await expect(page.getByText("Enter a whole number.")).toBeVisible();
  await page.getByLabel("Proof grace after the end date").fill("5");
  await expect(page.getByRole("tab", { name: /Policy timers \(2 unsaved\)/ })).toBeVisible();

  await page.getByRole("tab", { name: "Organisation" }).click();
  await page.getByRole("tab", { name: /Policy timers/ }).click();
  await expect(page.getByLabel("Approval deadline per level")).toHaveValue("5");
  await expect(pending.getByRole("list", { name: "Changes to save" }).getByRole("listitem")).toHaveText(["Approval deadline per level: 3 days → 5 days", "Allow cancelling after proof: Off → On"]);
  await pending.getByRole("button", { name: "Save 2 changes" }).click();
  await expect(pending).toContainText("Saved to the demo data");
  await expect(page.getByRole("tab", { name: "Policy timers", exact: true })).toBeVisible();
  await expect(page.getByLabel("Approval deadline per level")).toHaveValue("5");
  // Locked keys are shown, never edited.
  await expect(page.getByRole("listitem").filter({ hasText: "Settler may approve posting" })).toContainText("Fixed in code");

  await page.getByRole("tab", { name: "Change log" }).click();
  await expect(page.getByRole("table", { name: "Configuration changes" })).toContainText("Set Approval deadline per level to 5");
  expect(errors).toEqual([]);
});

test("organisation: add a sales unit, retire it with a reason, and bring it back", async ({ page }) => {
  await open(page, "organisation");
  const units = page.getByRole("region", { name: "Sales units" });
  await units.getByRole("button", { name: "Add sales unit" }).click();
  const dialog = page.getByRole("dialog", { name: "New sales unit" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter the unit code.")).toBeVisible();
  await dialog.getByLabel("Unit code").fill("su-w");
  await dialog.getByLabel("Unit name").fill("West");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(units.getByRole("row", { name: /West/ })).toContainText("SU-W");

  await units.getByRole("button", { name: "Retire West" }).click();
  const retire = page.getByRole("dialog", { name: "Retire West?" });
  await retire.getByLabel("Why?").fill("Merged into North");
  await retire.getByRole("button", { name: "Retire" }).click();
  await expect(units.getByRole("row", { name: /West/ })).toHaveCount(0);
  await units.getByText("Show retired (1)").click();
  await expect(units.getByRole("row", { name: /West/ })).toContainText("Retired");
  await units.getByRole("button", { name: "Bring back West" }).click();
  await expect(units.getByRole("row", { name: /West/ })).toContainText("Active");
});

test("finance mapping: the posting preview splits a sample into its documents and follows the fund check", async ({ page }) => {
  await open(page, "finance");
  const docs = page.getByRole("region", { name: "Posting documents" });
  await expect(docs).toContainText("Ready to post");
  await expect(docs).toContainText("Foreign principal");
  await expect(docs.getByRole("table")).toContainText("Customer credit note");
  await expect(docs.getByRole("row", { name: /Principal fund draw/ })).toContainText("AED 57,000");
  await expect(docs.getByRole("row", { name: /Distributor share/ })).toContainText("AED 40,000");
  await expect(docs).toContainText("Recovery AED 57,000 + distributor share AED 40,000 + margin adjustment AED 3,000 = base AED 100,000");
  await page.getByLabel("Principal fund position").selectOption("short");
  await expect(docs.getByRole("row", { name: /Principal debit note/ })).toBeVisible();
  await expect(docs).toContainText("Fund check No");

  // Retiring the only customer-document rule for discounts blocks posting with a configuration alert.
  const rules = page.getByRole("region", { name: "Posting rules" });
  await rules.getByRole("button", { name: /Customer document/ }).click();
  await rules.getByRole("button", { name: "Retire prl-cust-ae-discount" }).click();
  await page.getByRole("dialog").getByLabel("Why?").fill("Testing the alert");
  await page.getByRole("dialog").getByRole("button", { name: "Retire" }).click();
  await expect(docs).toContainText("Posting blocked");
  await expect(docs.getByRole("list", { name: "Why posting is blocked" })).toContainText("No customer-document rule for AE × discount");
});

test("delegation: an overlapping cover is refused before save; a cover is cancelled, never deleted", async ({ page }) => {
  await open(page, "delegation");
  await page.getByRole("button", { name: "Add cover" }).click();
  const dialog = page.getByRole("dialog", { name: "New cover" });
  await dialog.getByLabel("Person away").selectOption("ps-nadia");
  await dialog.getByLabel("Covered by").selectOption("ps-khalid");
  await dialog.getByLabel("Start date").fill("2026-10-15");
  await dialog.getByLabel("Last day").fill("2026-10-18");
  await expect(dialog.getByRole("list", { name: "Checks on this row" })).toContainText("Overlaps cover dlg-01 for Nadia Khoury");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await dialog.getByLabel("Start date").fill("2026-11-01");
  await dialog.getByLabel("Last day").fill("2026-11-05");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const list = page.getByRole("list", { name: "Delegations" });
  await expect(list.getByRole("listitem")).toHaveCount(2);

  await list.getByRole("listitem").first().getByRole("button", { name: /^Cancel/ }).click();
  const cancel = page.getByRole("dialog");
  await cancel.getByLabel("Why?").fill("Trip moved");
  await cancel.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByText("Show ended and cancelled (1)").click();
  await expect(list.getByRole("listitem").filter({ hasText: "Cancelled" })).toHaveCount(1);
});

test("Masters are editable: a customer account's scope and a person's status, logged in the change log", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=admin#/admin/masters");
  await page.getByRole("tab", { name: /Customer accounts/ }).click();
  const souq = page.getByRole("row", { name: /Souqline Cash & Carry/ });
  await expect(souq).toContainText("North");
  await souq.getByRole("button", { name: "Edit Souqline Cash & Carry" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit Souqline Cash & Carry" });
  await dialog.getByLabel("Sales unit").selectOption("su-central");
  await dialog.getByLabel("Customer group").selectOption("food_service");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(souq).toContainText("Central");
  await expect(page.getByRole("main")).toContainText("Saved to the demo data");

  await page.getByRole("tab", { name: /People/ }).click();
  const hamad = page.getByRole("row", { name: /Hamad Al Ketbi/ });
  await expect(hamad).toContainText("Left");
  await hamad.getByRole("button", { name: "Edit Hamad Al Ketbi" }).click();
  await page.getByRole("dialog").getByLabel("Status").selectOption("active");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(hamad).toContainText("Active");

  await page.getByRole("link", { name: "configuration change log" }).click();
  const log = page.getByRole("table", { name: "Configuration changes" });
  await expect(log.getByRole("row").nth(1)).toContainText("Updated person Hamad Al Ketbi: status Active");
  await expect(log.getByRole("row").nth(2)).toContainText("Updated customer account Souqline Cash & Carry: sales unit Central, customer group Food Service");
  expect(errors).toEqual([]);
});
