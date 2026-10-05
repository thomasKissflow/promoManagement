// The finance review desk (rebase T3.4, design v2 §2.4 ACT.FIN … R4; checklist T3.4-02): the seeded item at finance
// review (Souqline Summer Bulk, PRM-2026-0145), its lines with match evidence, the Settler's verdict, a proposed link
// applied, the four outcomes with the comments rule and the branch preview, then the arms in parallel: the initiator
// corrects master data and returns the co-funding, level 2 of record re-approves (marked), the join returns it to
// finance review.
import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("0145 at finance review: match evidence, the Settler outside its limits, SQ-DN-3307 linked, the comments rule and two arms in parallel", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/finance-review");
  const queue = page.getByRole("region", { name: "At finance review" });
  await expect(queue.getByRole("link", { name: /Souqline Summer Bulk/ })).toBeVisible();
  const detail = page.getByRole("region", { name: "Finance review: Souqline Summer Bulk" });
  await expect(detail.getByText("Matched · 80%")).toBeVisible();
  await expect(detail.getByText("AED 6,000 disputed")).toBeVisible();
  await expect(detail.getByText("Line SQ-DN-3290-L1: confidence 0.80 is below 0.90.")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Let the Settler complete it" })).toBeDisabled();
  // Send to posting alone with nothing cleared has no round to park.
  await expect(detail.getByText("Nothing is cleared for posting yet: accept lines or link a deduction first, or choose an outcome that returns it.")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Record the finance decision" })).toBeDisabled();

  await detail.getByRole("button", { name: "Link SQ-DN-3307 to PRM-2026-0145" }).click();
  await expect(page.getByRole("region", { name: "Link recorded" })).toContainText("SQ-DN-3307 → PRM-2026-0145: M1 · Applied now: you hold the activity's step.");
  await expect(detail.getByText("The round Send to posting parks: AED 54,400")).toBeVisible();
  const docs = detail.getByRole("list", { name: "Posting preview documents" });
  await expect(docs.getByRole("listitem", { name: "Customer credit note AED 54,400" })).toBeVisible();
  await expect(docs.getByRole("listitem", { name: /^Fund draw AED 29,531\.43$/ })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Record the finance decision" })).toBeEnabled();

  // Master data correction + a co-funding change: two arms in parallel, then back to finance review.
  await detail.getByRole("checkbox", { name: "Send to posting" }).uncheck();
  await detail.getByRole("checkbox", { name: "Master data correction" }).check();
  await detail.getByRole("checkbox", { name: "Claim or co-funding change" }).check();
  await detail.getByRole("radio", { name: "The principal co-funding" }).check();
  const branches = detail.getByRole("region", { name: "What this decision opens" });
  await expect(branches).toContainText("2 arms in parallel");
  await expect(branches).toContainText("Master data correction · Omar Haddad");
  await expect(branches).toContainText("Returned by finance · Omar Haddad");
  await expect(branches).toContainText("Re-approval after a finance change: Re-approval: level 2 of record (Khalid Nasser)");
  await expect(branches).toContainText("When every arm has closed, back to finance review.");
  await expect(detail.getByText("Comments are required unless the decision is Send to posting alone.")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Record the finance decision" })).toBeDisabled();
  await detail.getByLabel(/Finance comments/).fill("Co-funding should be 50% as agreed; the classification needs a fix.");
  await detail.getByRole("button", { name: "Record the finance decision" }).click();
  await expect(detail.getByRole("region", { name: "Decision recorded" })).toContainText("Master data correction + Co-funding change · now at Master data correction");
  const rework = page.getByRole("region", { name: "In the finance rework" });
  await expect(rework.getByText("Master data correction")).toBeVisible();
  await expect(rework.getByText("Returned by finance")).toBeVisible();
  // The desk with the open arms, and the initiator's record with both arms, fit a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  await page.goto("/?as=trade#/trade/execution/PRM-2026-0145");
  await expect(page.getByRole("region", { name: "Returned by finance", exact: true })).toBeVisible();
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  expect(errors).toEqual([]);
});

test("the arms run in parallel: master data corrected after the Worker's re-check, co-funding returned at 50%, level 2 re-approves (marked), back at finance review", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/finance-review/PRM-2026-0145");
  const detail = page.getByRole("region", { name: "Finance review: Souqline Summer Bulk" });
  await detail.getByRole("checkbox", { name: "Send to posting" }).uncheck();
  await detail.getByRole("checkbox", { name: "Master data correction" }).check();
  await detail.getByRole("checkbox", { name: "Claim or co-funding change" }).check();
  await detail.getByRole("radio", { name: "The principal co-funding" }).check();
  await detail.getByLabel(/Finance comments/).fill("Co-funding should be 50% as agreed.");
  await detail.getByRole("button", { name: "Record the finance decision" }).click();
  await expect(detail.getByRole("region", { name: "Decision recorded" })).toBeVisible();

  // The initiator's two arms (Omar holds them; the one-account demo collapse is said, D30).
  await page.goto("/?as=trade#/trade/execution/PRM-2026-0145");
  const md = page.getByRole("region", { name: "Master data correction", exact: true });
  await expect(md.getByText(/Acting as Omar Haddad/)).toBeVisible();
  await expect(md.getByRole("region", { name: "Exception Queue Worker re-check: Master data correction" })).toContainText("Re-check passes");
  await md.getByRole("button", { name: "Return to finance review" }).click();
  await expect(page.getByRole("region", { name: "Saved" })).toContainText("Master data correction closed · now at Returned by finance");
  const ret = page.getByRole("region", { name: "Returned by finance", exact: true });
  await ret.getByLabel("Principal co-funding, %").fill("50");
  await ret.getByRole("button", { name: "Return for re-approval" }).click();
  await expect(page.getByRole("region", { name: "Saved" })).toContainText("Returned by finance closed · now at Re-approval: level 2 of record");

  // Level 2 of record re-approves, marked as a re-approval after a finance change.
  await page.goto("/?as=approver#/approver/decisions/PRM-2026-0145");
  await expect(page.getByRole("list", { name: "Re-approvals after a finance change" }).getByRole("link", { name: /Souqline Summer Bulk/ })).toBeVisible();
  const re = page.getByRole("region", { name: "Re-approval: Souqline Summer Bulk" });
  await expect(re).toContainText("Re-approval after a finance change");
  await expect(re).toContainText("60% → 50%");
  await re.getByRole("button", { name: "Re-approve level 2" }).click();
  await expect(page.getByRole("region", { name: "Decision recorded" })).toContainText("Level 2 re-approved");

  // The re-approval decision fits a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  await page.setViewportSize({ width: 1440, height: 900 });

  // The join takes it back to finance review, with the co-funding change shown.
  await page.goto("/?as=claims#/claims/finance-review/PRM-2026-0145");
  const back = page.getByRole("region", { name: "Finance review: Souqline Summer Bulk" });
  await expect(back.getByText("co-funding 50% (60% on entry)", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: "At finance review" }).getByRole("link", { name: /Souqline Summer Bulk/ })).toBeVisible();
  expect(errors).toEqual([]);
});
