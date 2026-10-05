// Posting approval and the ERP monitor (rebase T3.4, design v2 §2.4 ACT.POST_APPR / ACT.ERP, §3.5; checklist T3.4-03;
// D29, D67): 0144 with its two overnight deductions linked, cleared for posting by the Settler within its limits, posts
// two documents (distributor share and margin are zero and said so); a send back reverses the parked set first; Summer
// Chill's Act 2–4 on the new spine parks Round 2 at 421,400 with the four documents (N11), posts to the Simulated ERP,
// the Settler's watch completes ERP, Halden accepts the proof and the review closes.
import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { raiseAct2Disputes, replyAsRetailer } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

/** 0144: both overnight deductions linked from the finance review desk, then the Settler clears it for posting. */
async function settle0144(page: Page): Promise<void> {
  await page.goto("/?as=claims#/claims/finance-review");
  await page.getByRole("button", { name: "Link DF-CLM-0613 to PRM-2026-0144" }).click();
  await expect(page.getByRole("region", { name: "Link recorded" })).toContainText("DF-CLM-0613 → PRM-2026-0144: M1 · Link applied now because you are also the current assignee (one-account demo, D30).");
  await page.getByRole("button", { name: "Link DF-CLM-0614 to PRM-2026-0144" }).click();
  await expect(page.getByRole("region", { name: "Link recorded" })).toContainText("DF-CLM-0614 → PRM-2026-0144");
  await page.goto("/?as=claims#/claims/finance-review/PRM-2026-0144");
  const detail = page.getByRole("region", { name: "Finance review: Bars Back to School" });
  const preview = detail.getByRole("list", { name: "Posting preview documents" });
  await expect(preview.getByRole("listitem")).toHaveCount(2);
  await expect(detail.getByText("Distributor share and margin adjustment are zero: not posted.")).toBeVisible();
  await expect(detail.getByText("2 lines cleared for posting (AED 65,100).")).toBeVisible();
  await detail.getByRole("button", { name: "Let the Settler complete it" }).click();
  await expect(detail.getByText(/completed finance review of 1 activity, AED 65,100 cleared for posting/)).toBeVisible();
}

test("0144: the Settler clears it for posting; posting approval shows 2 documents, a person approves, ERP completes (Simulated ERP)", async ({ page }) => {
  const errors = trackErrors(page);
  await settle0144(page);
  await page.goto("/?as=finance#/finance/posting/PRM-2026-0144");
  const d = page.getByRole("region", { name: "Posting approval: Bars Back to School" });
  const docs = d.getByRole("list", { name: "Documents to post" });
  await expect(docs.getByRole("listitem")).toHaveCount(2);
  await expect(docs.getByRole("listitem", { name: "Customer credit note AED 65,100" })).toBeVisible();
  await expect(docs.getByRole("listitem", { name: "Principal debit note AED 65,100" })).toBeVisible();
  await expect(d.getByText("Distributor share and margin adjustment are zero: not posted.")).toBeVisible();
  await expect(d.getByText("Parked (Simulated ERP)").first()).toBeVisible();
  await expect(d.getByText("PRM-2026-0144:R1:A3:park")).toBeVisible();
  await expect(d.getByText(/No agent acts at posting approval/)).toBeVisible();
  await d.getByRole("button", { name: "Approve posting · AED 65,100" }).click();
  await expect(d.getByRole("region", { name: "Decision recorded" })).toContainText("Posted to the Simulated ERP · now at ERP posting");
  await page.goto("/?as=finance#/finance/erp");
  const waiting = page.getByRole("listitem", { name: "Awaiting ERP references: Bars Back to School" });
  await expect(waiting).toContainText("Simulated ERP");
  await waiting.getByRole("button", { name: "Complete ERP posting" }).click();
  await expect(page.getByRole("region", { name: "ERP update" })).toContainText("Bars Back to School: ERP references returned (Simulated ERP): ERP posting completed.");
  await expect(page.getByRole("region", { name: "Awaiting ERP references" }).getByText("Nothing waits on the ERP")).toBeVisible();
  expect(errors).toEqual([]);
});

test("send back from posting approval reverses the parked set before anything posts (D67)", async ({ page }) => {
  const errors = trackErrors(page);
  await settle0144(page);
  await page.goto("/?as=finance#/finance/posting/PRM-2026-0144");
  const d = page.getByRole("region", { name: "Posting approval: Bars Back to School" });
  await expect(d.getByRole("button", { name: "Send back and reverse" })).toBeDisabled();
  await d.getByLabel("Send back to Finance review: why").fill("Recheck the debit note account");
  await d.getByRole("button", { name: "Send back and reverse" }).click();
  await expect(d.getByRole("region", { name: "Decision recorded" })).toContainText("Sent back to Finance review · the parked set is reversed before posting");
  await page.goto("/?as=finance#/finance/erp");
  const row = page.getByRole("row", { name: /STL-2026-0324/ });
  await expect(row).toContainText("Reversed before posting");
  await expect(row).toContainText("Recheck the debit note account");
  expect(errors).toEqual([]);
});

test("Summer Chill on the new spine: 468,200 claimed, the link (M1), Insufficient proof + Send to posting, the Worker's re-check, Round 2 at 421,400 = fund draw 216,720 + distributor share 160,533.34 + margin 24,080 (N11), posted, accepted, reviewed", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  // Act 2: the dispute on 36,000 (three stores) and the 22,800 duplicate; the proven 132,000 is accepted.
  await raiseAct2Disputes(page);
  await page.goto("/?as=claims#/claims/finance-review");
  await page.getByRole("button", { name: "Link DN-PG-2291 to PRM-2026-0142" }).click();
  await expect(page.getByRole("region", { name: "Link recorded" })).toContainText("DN-PG-2291 → PRM-2026-0142: M1 · Link applied now because you are also the current assignee (one-account demo, D30).");
  await page.goto("/?as=claims#/claims/finance-review/PRM-2026-0142");
  const fr = page.getByRole("region", { name: "Finance review: Summer Chill" });
  await expect(fr.getByText("statement AED 468,200", { exact: false })).toBeVisible();
  await fr.getByRole("checkbox", { name: "Insufficient proof" }).check();
  await fr.getByLabel(/Finance comments/).fill("Motor City has no photo yet; the rest is cleared.");
  await expect(fr.getByRole("region", { name: "What this decision opens" })).toContainText("When every arm has closed, on to posting approval (the round is parked then).");
  await fr.getByRole("button", { name: "Record the finance decision" }).click();
  await expect(fr.getByRole("region", { name: "Decision recorded" })).toContainText("now at Proof rework");

  // The proof arm: the Exception Queue Worker keeps it while the missing-evidence dispute is open.
  await page.goto("/?as=trade#/trade/execution/PRM-2026-0142");
  const arm = page.getByRole("region", { name: "Proof rework", exact: true });
  await expect(arm.getByRole("region", { name: "Exception Queue Worker re-check: Proof rework" })).toContainText("DSP-2026-031: the missing-evidence dispute on DN-PG-2291-L4 (AED 36,000) is still open.");
  await expect(arm.getByRole("button", { name: "Return to finance review" })).toBeDisabled();

  // Act 3: Faisal replies, Mariam accepts the photo and resolves both disputes.
  await replyAsRetailer(page);
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await page.getByLabel("What you checked").fill("Gondola end with the promotion banner and the 1.5L range visible");
  await page.getByRole("button", { name: "Display is present" }).click();
  await page.getByRole("button", { name: "Resolve: AED 24,000 recovered, AED 12,000 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-032");
  await page.getByRole("button", { name: "Resolve: AED 22,800 recovered, AED 0 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();

  // The Worker re-checks, then the proof arm returns: on to posting approval, Round 2 parked.
  await page.goto("/?as=trade#/trade/execution/PRM-2026-0142");
  await expect(arm.getByRole("region", { name: "Exception Queue Worker re-check: Proof rework" })).toContainText("Re-check passes");
  await arm.getByRole("button", { name: "Return to finance review" }).click();
  await expect(page.getByRole("region", { name: "Saved" })).toContainText("Proof rework closed · now at Posting approval");

  // Act 3: Arjun's posting approval with the four documents.
  await page.goto("/?as=finance#/finance/posting/PRM-2026-0142");
  const post = page.getByRole("region", { name: "Posting approval: Summer Chill" });
  const docs = post.getByRole("list", { name: "Documents to post" });
  await expect(docs.getByRole("listitem", { name: "Customer credit note AED 421,400" })).toBeVisible();
  await expect(docs.getByRole("listitem", { name: "Fund draw AED 216,720" })).toBeVisible();
  await expect(docs.getByRole("listitem", { name: "Distributor share AED 160,533.34" })).toBeVisible();
  await expect(docs.getByRole("listitem", { name: "Margin adjustment AED 24,080" })).toBeVisible();
  await expect(post.getByText("Round 2 · attempt 2").first()).toBeVisible();
  await expect(post.getByText("PRM-2026-0142:R2:A2:park")).toBeVisible();
  await post.getByRole("button", { name: "Approve posting · AED 421,400" }).click();
  await expect(post.getByRole("region", { name: "Decision recorded" })).toContainText("Posted to the Simulated ERP · now at ERP posting");

  // ERP on the next catch-up: the Settler's watch completes it.
  await page.goto("/?as=finance#/finance/erp");
  const waiting = page.getByRole("listitem", { name: "Awaiting ERP references: Summer Chill" });
  await waiting.getByRole("button", { name: "Run the Settler's watch now" }).click();
  await expect(page.getByRole("region", { name: "ERP update" })).toContainText("completed ERP posting on 1 activity (Simulated ERP)");

  // Act 4: Halden accepts the proof; the posted documents it may see.
  await page.goto("/?as=principal#/principal/proof");
  const proof = page.getByRole("region", { name: "Proof acceptance: Summer Chill" });
  const posted = proof.getByRole("list", { name: "Posted documents" });
  await expect(posted).toContainText("Fund draw");
  await expect(posted).not.toContainText("Distributor share");
  await expect(proof.getByText("posted AED 444,200", { exact: false })).toBeVisible();
  await proof.getByRole("button", { name: "Accept the proof" }).click();
  await expect(proof.getByRole("region", { name: "Decision recorded" })).toContainText("Accepted · now at Review");

  // Act 5: the review closes at Review.
  await page.goto("/?as=trade#/trade/reviews/PRM-2026-0142");
  const review = page.getByRole("region", { name: "Review on the activity spine" });
  await review.getByRole("button", { name: "Close review" }).click();
  await expect(review).toContainText("Review closed: the activity is completed");
  expect(errors).toEqual([]);
});

test("the money records fit at 390px: finance review, posting approval, the ERP monitor, execution and proof", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await settle0144(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/?as=claims#/claims/finance-review/PRM-2026-0144", "/?as=finance#/finance/posting/PRM-2026-0144", "/?as=finance#/finance/erp", "/?as=trade#/trade/execution/PRM-2026-0149", "/?as=trade#/trade/execution/PRM-2026-0142"]) {
    await page.goto(path);
    await expect(page.locator("main h2").first()).toBeVisible();
    await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
    expect({ path, ...(await expectFits(page)) }).toEqual({ path, overflowing: [], mainOverflows: false });
  }
  expect(errors).toEqual([]);
});

test("after posting, Halden disputes 0147's proof on pricing: routed to the initiator, answered from Execution and proof, then accepted (D59)", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/finance-review");
  await page.getByRole("button", { name: "Link DF-CLM-0612 to PRM-2026-0147" }).click();
  await expect(page.getByRole("region", { name: "Link recorded" })).toContainText("DF-CLM-0612 → PRM-2026-0147");
  await page.getByRole("button", { name: "Link DF-CLM-0615 to PRM-2026-0147" }).click();
  await expect(page.getByRole("region", { name: "Link recorded" })).toContainText("DF-CLM-0615 → PRM-2026-0147");
  await page.goto("/?as=claims#/claims/finance-review/PRM-2026-0147");
  const fr = page.getByRole("region", { name: "Finance review: Chill Back to School" });
  await fr.getByRole("button", { name: "Record the finance decision" }).click();
  await expect(fr.getByRole("region", { name: "Decision recorded" })).toContainText("Send to posting · now at Posting approval");
  await page.goto("/?as=finance#/finance/posting/PRM-2026-0147");
  const post = page.getByRole("region", { name: "Posting approval: Chill Back to School" });
  await post.getByRole("button", { name: /^Approve posting/ }).click();
  await expect(post.getByRole("region", { name: "Decision recorded" })).toBeVisible();
  await page.goto("/?as=finance#/finance/erp");
  await page.getByRole("listitem", { name: "Awaiting ERP references: Chill Back to School" }).getByRole("button", { name: "Complete ERP posting" }).click();
  await expect(page.getByRole("region", { name: "ERP update" })).toBeVisible();

  // Halden disputes on pricing: the route is shown before it is sent.
  await page.goto("/?as=principal#/principal/proof/PRM-2026-0147");
  const proof = page.getByRole("region", { name: "Proof acceptance: Chill Back to School" });
  await proof.getByRole("radio", { name: "Dispute it" }).check();
  await proof.getByLabel("Reason").selectOption({ label: "Pricing Issue" });
  await expect(proof.getByText(/^Reviewed by the initiator \(Omar Haddad\), then back to you\./)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  await page.setViewportSize({ width: 1440, height: 900 });
  await proof.getByLabel("What is disputed (the reviewer reads it)").fill("The Orange 1.5L rate is above the agreement.");
  await proof.getByRole("button", { name: "Send the dispute" }).click();
  await expect(proof.getByRole("region", { name: "Decision recorded" })).toContainText("Disputed · now at Principal dispute: initiator review");

  // The initiator answers from Execution and proof (Omar holds it; the demo collapse is said, D30).
  await page.goto("/?as=trade#/trade/execution/PRM-2026-0147");
  const card = page.getByRole("listitem", { name: "Principal dispute: Chill Back to School" });
  await expect(card).toContainText("Pricing Issue");
  await expect(card).toContainText("The Orange 1.5L rate is above the agreement.");
  await card.getByLabel("Response (the principal decides again on it)").fill("The rate is the agreed one: clause 3 of the agreement.");
  await card.getByRole("button", { name: "Settle the dispute" }).click();
  await expect(page.getByRole("region", { name: "Saved" })).toContainText("Dispute settled on Chill Back to School: now back to the principal, who accepts or disputes again.");

  // Back with Halden, the response shown; it accepts.
  await page.goto("/?as=principal#/principal/proof/PRM-2026-0147");
  await expect(proof).toContainText("Response to your dispute: The rate is the agreed one: clause 3 of the agreement.");
  await proof.getByRole("button", { name: "Accept the proof" }).click();
  await expect(proof.getByRole("region", { name: "Decision recorded" })).toContainText("Accepted · now at Review");
  expect(errors).toEqual([]);
});
