import { expect, test } from "@playwright/test";
import { atDesignInstant, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

// Side trip · "SLA breach moves an approval into its overdue twin" (design v2 §8.3, P4): Winter Hair Rituals has waited
// at level 2 past the 3-day approval deadline. Kissflow does not move items on a breach, so the Deadline Shepherd sets
// SLA_Breached_L2 and submits it into the overdue step in the presenter's session; the escalation is notified and can
// decide there, recorded for the escalation person.
test("the Deadline Shepherd moves a level past its deadline into the overdue step, and the escalation approves it there", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);

  // Before: past its deadline at level 2, not moved yet.
  await page.goto("/?as=approver#/approver/decisions");
  const l2 = page.getByRole("region", { name: "Level 2 · Sales Manager" });
  await expect(l2.getByRole("link", { name: /Winter Hair Rituals/ })).toContainText(/Overdue by \d+ days?/);
  await expect(l2.getByRole("link", { name: /Winter Hair Rituals/ })).not.toContainText("Escalated");

  // The Agent console: Run now on the Deadline Shepherd.
  await page.goto("/?as=admin#/admin/agents");
  const shepherd = page.getByRole("region", { name: "Deadline Shepherd", exact: true });
  await shepherd.getByRole("button", { name: "Run now" }).click();
  await expect(shepherd.getByRole("status")).toContainText("moved 1 overdue approval into the overdue step");
  const run = shepherd.locator("ol > li").filter({ hasText: "Winter Hair Rituals" }).first();
  await expect(run).toContainText("Set SLA_Breached_L2 and submitted Winter Hair Rituals into the overdue step: now at Sales Manager approval overdue");
  await expect(run).toContainText("Level 2 passed its 3-day approval deadline");

  // After: in the overdue step, with the escalation able to decide.
  await page.goto("/?as=approver#/approver/decisions");
  await expect(page.getByRole("region", { name: "Level 2 · Sales Manager" }).getByRole("link", { name: /Winter Hair Rituals/ })).toContainText("Escalated");
  await page.getByRole("button", { name: /^Notices: \d+/ }).click();
  await expect(page.getByRole("list", { name: "Notices" })).toContainText("Winter Hair Rituals (PRM-2026-0157) is overdue at level 2");
  await page.keyboard.press("Escape");

  await page.goto("/?as=approver#/approver/decisions/PRM-2026-0157");
  const brief = page.getByRole("region", { name: "Level decision: Winter Hair Rituals" });
  const level = brief.getByRole("region", { name: "Level 2 · Sales Manager" });
  await expect(level).toContainText("Sales Manager approval overdue");
  await expect(level).toContainText("Nadia Khoury");
  await expect(level).toContainText("Can decide in the overdue step too");
  await brief.getByLabel("Decide as").selectOption({ label: "Nadia Khoury (escalation)" });
  await expect(brief).toContainText("Acting as Nadia Khoury · level 2 approvers and escalation");
  await brief.getByRole("button", { name: "Approve level 2 · AED 240,000" }).click();
  await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("Level 2 approved · now with Lina Farouk for principal approval");
  await expect(brief.getByRole("list", { name: "Approval route" }).getByRole("listitem").filter({ hasText: "Level 2" })).toContainText("Approved by Nadia Khoury");

  // The activity log names the agent for the move and the person for the decision.
  await page.goto("/?as=trade#/trade/promotions/PRM-2026-0157?tab=activity");
  const log = page.getByRole("list", { name: "Activity log" });
  await expect(log).toContainText("Level 2 of Winter Hair Rituals passed its 3-day deadline: moved to the overdue step");
  await expect(log.getByRole("listitem").filter({ hasText: "passed its 3-day deadline" })).toContainText("Deadline Shepherd");
  expect(errors).toEqual([]);
});
