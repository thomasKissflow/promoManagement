import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { approveFundsStep, submitRamadan } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

// Act 7 on the new spine · "The right keys, the right people": Governed routes Ramadan Hydration 2027 to funds review
// (envelope at 97%), then four levels named from the directory. Farah (level 1) edits a line as co-author and approves;
// levels 2 and 3 play as a labelled fast-forward; level 4 runs because co-funding is 60% and 610K is above 500K, and
// Tariq reads the brief and approves; then Daniel approves for Halden after the internal chain.
test("Act 7 · funds review, level 1 as co-author, levels 2–3 fast-forwarded, level 4 with the brief, then the principal approves", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await submitRamadan(page);

  // Funds control: the Guardian's alert leads to funds review.
  await page.goto("/?as=finance#/finance/funds");
  const alert = page.getByRole("article", { name: "Guardian alert: Halden FY27 H1" });
  await expect(alert).toContainText("Move AED 40,000 from PRM-2026-0158-L12");
  await alert.getByRole("link", { name: "Decide the funds step" }).click();
  await expect(page).toHaveURL(/#\/finance\/approvals\/PRM-2027-0007$/);

  // Funds review: AED 610,000 at 97%, funds risk 51 medium with Palmgate's 18%, and where it goes next by name.
  const decision = page.getByRole("region", { name: "Funds decision: Ramadan Hydration 2027" });
  await expect(decision).toContainText("97% of Halden FY27 H1");
  await expect(decision.getByRole("region", { name: "Funds risk" }).getByLabel("Funds risk 51 out of 100, medium")).toBeVisible();
  await expect(decision).toContainText("Goes to Farah Mansour, Key Account Lead (level 1) next");
  await expect(decision).toContainText("Acting as Arjun Menon");
  await approveFundsStep(page, { navigate: false });
  await expect(page.getByRole("list", { name: "Awaiting your funds approval" })).not.toContainText("Ramadan Hydration 2027");

  // Decisions by level: Ramadan waits at level 1 with its deadline; Farah edits as co-author, then approves.
  await page.goto("/?as=approver#/approver/decisions");
  const l1 = page.getByRole("region", { name: "Level 1 · Key Account Lead" });
  await expect(l1.getByRole("link", { name: /Ramadan Hydration 2027/ })).toContainText("Due in 3 days");
  await l1.getByRole("link", { name: /Ramadan Hydration 2027/ }).click();
  const brief = page.getByRole("region", { name: "Level decision: Ramadan Hydration 2027" });
  await expect(brief.getByRole("region", { name: "Level 1 · Key Account Lead" })).toContainText("Farah Mansour");
  await expect(brief).toContainText("Acting as Farah Mansour · level 1 approvers");
  await expect(brief).toContainText("Applied now because you are also the current assignee");
  await expect(brief).toContainText("Routing re-verified: the approvers match the routing of record and the directory behind it.");
  const coauthor = brief.getByRole("region", { name: "Edit as co-author" });
  await coauthor.getByLabel("Sell-out target for Palmgate Al Ain").fill("700");
  await expect(coauthor.getByRole("region", { name: "Co-author changes" })).toContainText("1 line changed · AED 610,000 (no change in spend)");
  await coauthor.getByRole("button", { name: "Save as co-author" }).click();
  await expect(coauthor.getByText(/Saved to the demo data/)).toBeVisible();
  await expect(brief.getByRole("region", { name: "Changed since submit" })).toContainText("Farah Mansour: Updated Ramadan Hydration 2027: AED 610,000");
  await brief.getByRole("button", { name: "Approve level 1 · AED 610,000" }).click();
  await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("Level 1 approved · now with Khalid Nasser, Sales Manager (level 2)");

  // Levels 2 and 3: the presenter's labelled fast-forward, each recorded for its approver of record.
  const ff = brief.getByRole("region", { name: "Presenter: fast-forward" });
  await expect(ff).toContainText("Approve level 2 (Khalid Nasser) and level 3 (Nadia Khoury) as their approvers of record");
  await ff.getByRole("button", { name: "Fast-forward levels 2 and 3" }).click();

  // Level 4: why it runs, the rules verdict and the brief; Tariq approves.
  const l4 = brief.getByRole("region", { name: "Level 4 · Commercial Director" });
  await expect(l4).toContainText("Tariq Al Mansoori");
  const route = brief.getByRole("list", { name: "Approval route" });
  await expect(route.getByRole("listitem").filter({ hasText: "Level 4" })).toContainText("Level 4 required below full principal funding; Level 4 required above 500,000");
  await expect(route.getByRole("listitem").filter({ hasText: "Level 2" })).toContainText("Approved by Khalid Nasser");
  await expect(route.getByRole("listitem").filter({ hasText: "Level 3" })).toContainText("Approved by Nadia Khoury");
  await expect(brief.getByRole("region", { name: "Rules verdict" })).toContainText("Approve with note");
  const ai = brief.getByRole("region", { name: "AI + rules: Approval brief" });
  await expect(ai).toContainText("AI not used: AI calls are stubbed in this test run");
  await expect(ai).toContainText("Rules: Approve with note");
  await expect(brief).toContainText("Acting as Tariq Al Mansoori · level 4 approvers");
  await brief.getByRole("button", { name: "Approve level 4 · AED 610,000" }).click();
  await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("Level 4 approved · now with Daniel Brooks for principal approval");

  // The principal: Daniel approves after the internal chain, with Halden's share and the approvals on record.
  await page.goto("/?as=principal#/principal/approvals");
  await expect(page.getByRole("region", { name: "Awaiting you", exact: true }).getByRole("link", { name: /Ramadan Hydration 2027/ })).toContainText("Your share AED 366,000 · 60%");
  const principal = page.getByRole("region", { name: "Principal approval: Ramadan Hydration 2027" });
  await expect(principal).toContainText("AED 366,000 excluding tax");
  await expect(principal.getByRole("list", { name: "Approval route" }).getByRole("listitem").filter({ hasText: "Level 1" })).toContainText("Approved by Farah Mansour");
  await principal.getByRole("button", { name: "Approve · AED 610,000" }).click();
  await expect(principal.getByRole("region", { name: "Decision recorded" })).toContainText("Approved · now at Approved: agreement issued");

  // Trade Marketing reads it on the spine in Promotion 360; the notices went to the next approvers on the way.
  await page.goto("/?as=trade#/trade/promotions/PRM-2027-0007?tab=approvals");
  const spine = page.getByRole("region", { name: "On the activity spine" });
  await expect(spine).toContainText("Approved: agreement issued");
  await expect(spine.getByRole("list", { name: "Activity spine" })).toContainText("Approved: current stage");
  await page.goto("/?as=approver#/approver/decisions");
  await page.getByRole("button", { name: /^Notices: \d+/ }).click();
  await expect(page.getByRole("list", { name: "Notices" })).toContainText("Ramadan Hydration 2027 (PRM-2027-0007): level 4 approval pending");
  expect(errors).toEqual([]);
});

test("jumping straight to Act 7: two activities wait at funds review, and level 2 holds one escalated and one past its deadline", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=finance#/finance/approvals");
  await expect(page.getByRole("list", { name: "Awaiting your funds approval" }).getByRole("link")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Funds decision: Summer Prep Water" })).toContainText("Goes to Grace Mathew, Sales Manager (level 2) next");
  await page.goto("/?as=approver#/approver/decisions");
  const l2 = page.getByRole("region", { name: "Level 2 · Sales Manager" });
  await expect(l2.getByRole("link")).toHaveCount(2);
  await expect(l2.getByRole("link", { name: /Cash & Carry Ramadan Bulk/ })).toContainText("Escalated");
  await expect(l2.getByRole("link", { name: /Winter Hair Rituals/ })).toContainText(/Overdue by \d+ days?/);
  const stats = page.getByRole("region", { name: "Decisions" });
  await expect(stats).toContainText("Past the deadline");
  await page.goto("/?as=principal#/principal/approvals");
  await expect(page.getByRole("region", { name: "Awaiting you", exact: true })).toContainText("Nothing waits on your approval right now.");
  expect(errors).toEqual([]);
});

test("the principal's return: Daniel disputes with a reason, Omar edits and resubmits, and it comes back through level 1 marked as a re-approval", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  // Cash & Carry Ramadan Bulk waits in level 2's overdue step: Khalid (the approver of record) approves; it goes to Halden.
  await page.goto("/?as=approver#/approver/decisions/PRM-2026-0166");
  const brief = page.getByRole("region", { name: "Level decision: Cash & Carry Ramadan Bulk" });
  await expect(brief.getByLabel("Decide as")).toBeVisible();
  await brief.getByRole("button", { name: "Approve level 2 · AED 460,000" }).click();
  await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("now with Daniel Brooks for principal approval");

  // Daniel disputes with a reason.
  await page.goto("/?as=principal#/principal/approvals/PRM-2026-0166");
  const detail = page.getByRole("region", { name: "Principal approval: Cash & Carry Ramadan Bulk" });
  await detail.getByRole("radio", { name: /^Dispute/ }).check();
  await detail.getByLabel(/^Note/).fill("Split the bulk weeks around our own Ramadan push.");
  await detail.getByRole("button", { name: "Dispute and return" }).click();
  await expect(detail.getByRole("region", { name: "Decision recorded" })).toContainText("Disputed · returned to the initiator with your reason");
  await expect(page.getByRole("region", { name: "Returned by you" })).toContainText("Cash & Carry Ramadan Bulk");

  // Trade Marketing: returned by the principal, edit and resubmit from the builder.
  await page.goto("/?as=trade#/trade/workspace");
  const returned = page.getByRole("region", { name: "Returned by the principal" });
  await expect(returned).toContainText("“Split the bulk weeks around our own Ramadan push.”");
  await returned.getByRole("link", { name: /Cash & Carry Ramadan Bulk/ }).click();
  await expect(page).toHaveURL(/#\/trade\/new\/PRM-2026-0166$/);
  await expect(page.getByRole("region", { name: "Returned by the principal" })).toContainText("Returned by Daniel Brooks");
  await page.goto("/?as=trade#/trade/new/PRM-2026-0166?step=review");
  const review = page.getByRole("region", { name: "Step 6 of 6: Review & submit" });
  await expect(review.getByRole("region", { name: "Submit" })).toContainText("Acting as Omar Haddad");
  await review.getByRole("button", { name: "Submit · AED 460,000" }).click();
  await expect(review.getByRole("region", { name: "Submitted" })).toContainText("Sent to level 1");

  // Back through the internal chain from level 1, marked as a re-approval.
  await page.goto("/?as=approver#/approver/decisions");
  await expect(page.getByRole("region", { name: "Level 1 · Key Account Lead" }).getByRole("link", { name: /Cash & Carry Ramadan Bulk/ })).toContainText("Re-approval after the principal's return");
  expect(errors).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`Funds review, Decisions, the principal's Approvals and their records fit a ${width}px screen`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/?as=finance#/finance/funds", "/?as=finance#/finance/approvals/PRM-2026-0170", "/?as=approver#/approver/decisions", "/?as=approver#/approver/decisions/PRM-2026-0166", "/?as=principal#/principal/approvals", "/?as=finance#/finance/funds/PRM-2026-0158", "/?as=trade#/trade/promotions/PRM-2026-0166?tab=approvals"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
      expect({ path, ...(await expectFits(page)) }).toEqual({ path, overflowing: [], mainOverflows: false });
    }
    expect(errors).toEqual([]);
  });
}
