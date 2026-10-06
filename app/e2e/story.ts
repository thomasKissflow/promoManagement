// Storyline beats shared by the act specs (product/STORYLINE.md). Each act spec starts from a fresh browser context, so
// later acts replay the earlier beats through the UI first. Every beat opens its own page unless told it is already
// there ({ navigate: false }): the storyline spec lands on each page with the guided demo's Go button instead.
import { expect, type Page } from "@playwright/test";

interface From {
  /** Open the beat's page first (default). False when the page is already open, e.g. after a guided-demo Go. */
  navigate?: boolean;
}

/** Act 2: Mariam drafts and sends the dispute on DN-PG-2291 (36,000 gate hold + 22,800 duplicate). */
export async function raiseAct2Disputes(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  await page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toBeVisible();
}

/** Act 3, Faisal's side: concede two stores, send a photo for Motor City, accept the duplicate. Starts on DSP-2026-031. */
export async function replyAsRetailer(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=retail#/retail/disputes/DSP-2026-031");
  await page.getByRole("group", { name: "Palmgate Silicon Oasis" }).getByText("Accept the deduction").click();
  await page.getByRole("group", { name: "Palmgate Al Qusais" }).getByText("Accept the deduction").click();
  await page.getByRole("group", { name: "Palmgate Motor City" }).getByText("Send a photo").click();
  await page.getByLabel("Photo for Palmgate Motor City", { exact: true }).setInputFiles({ name: "motor-city-gondola.jpg", mimeType: "image/jpeg", buffer: Buffer.from("demo") });
  await expect(page.getByText("We accept the deduction for Palmgate Silicon Oasis and Palmgate Al Qusais (AED 24,000). We attached a photo from our staff for Palmgate Motor City.")).toBeVisible();
  await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-032");
  await page.getByRole("button", { name: "Send reply to Crescent Bay" }).click();
  await expect(page.getByText("Your reply is with Crescent Bay. You will see their decision here.")).toBeVisible();
}

/**
 * Act 2 on the new spine (rebase T3.4b; checklist T3.4-09): on DN-PG-2291 Mariam records the match the rules found
 * (Matched, D58), sends the dispute (36,000 for three stores + the 22,800 duplicate), links the deduction to Summer Chill
 * (M1 in the one-account demo, D30) and closes the remainder (already disputed). At finance review she records
 * Insufficient proof + Send to posting: the proof arm opens, and the round parks when it closes. Starts on the record.
 */
export async function act2OnTheSpine(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await recordAct2Match(page);
  await raiseAct2Disputes(page, { navigate: false });
  await linkCloseAndDecideAct2(page);
}

/** Act 2: record the match the rules found on DN-PG-2291 (Matched). On the record. */
export async function recordAct2Match(page: Page): Promise<void> {
  const deduction = page.getByRole("region", { name: "Deduction", exact: true });
  await deduction.getByRole("button", { name: "Record the match: Matched" }).click();
  await expect(deduction.getByRole("button", { name: /^Record the match/ })).toHaveCount(0);
}

/** Act 2, after the dispute: link DN-PG-2291 to Summer Chill (M1), close the remainder, Insufficient proof + Send to posting. On the record. */
export async function linkCloseAndDecideAct2(page: Page): Promise<void> {
  await linkAndCloseAct2(page);
  await page.getByRole("region", { name: "Deduction", exact: true }).getByRole("link", { name: "Open Summer Chill at finance review" }).click();
  await decideAct2AtFinance(page, { navigate: false });
}

/** Act 2: link DN-PG-2291 to Summer Chill (M1, D30) and close the remainder (already disputed). On the record. */
export async function linkAndCloseAct2(page: Page): Promise<void> {
  const deduction = page.getByRole("region", { name: "Deduction", exact: true });
  await deduction.getByRole("button", { name: "Link DN-PG-2291 to Summer Chill" }).click();
  await expect(deduction.getByRole("region", { name: "Link recorded" })).toContainText("DN-PG-2291 → PRM-2026-0142: M1 · Link applied now because you are also the current assignee (one-account demo, D30).");
  await deduction.getByRole("button", { name: "Close with a dispute · AED 22,800" }).click();
  await expect(deduction).toContainText("Closed DN-PG-2291: the remainder was already disputed.");
}

/** Act 2 at finance review: the Settler stays outside its limits (3 stores held), so Mariam records Insufficient proof + Send to posting. */
export async function decideAct2AtFinance(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=claims#/claims/finance-review/PRM-2026-0142");
  const fr = page.getByRole("region", { name: "Finance review: Summer Chill" });
  // story-04: the rules suggest what the beat says (36,000 of the disputed 58,800 is for missing proof); Mariam records it.
  await expect(fr).toContainText("The line decisions suggest: Send to posting + Insufficient proof");
  await expect(fr).toContainText("AED 36,000 of it for missing proof");
  await expect(fr.getByRole("checkbox", { name: "Insufficient proof" })).toBeChecked();
  await fr.getByRole("checkbox", { name: "Insufficient proof" }).check();
  await fr.getByLabel(/Finance comments/).fill("Motor City has no photo yet; the rest is cleared.");
  await fr.getByRole("button", { name: "Record the finance decision" }).click();
  await expect(fr.getByRole("region", { name: "Decision recorded" })).toContainText("now at Proof rework");
}

/** Act 3, Mariam's side: confirm the display on Faisal's photo and resolve both disputes. Starts on DSP-2026-031. */
export async function resolveAsAnalyst(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await page.getByLabel("What you checked").fill("Gondola end with the promotion banner and the 1.5L range visible");
  await page.getByRole("button", { name: "Display is present" }).click();
  await page.getByRole("button", { name: "Resolve: AED 24,000 recovered, AED 12,000 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-032");
  await page.getByRole("button", { name: "Resolve: AED 22,800 recovered, AED 0 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();
}

/**
 * Act 3 to posting on the new spine (rebase T3.4b/c): Mariam resolves both disputes; the proof rework closes once the
 * Exception Queue Worker's re-check passes (decided in the initiator's session, labelled); Round 2 parks at 421,400 and
 * Arjun approves the posting with its four documents (a person, D29); the Settler's watch completes ERP posting on the
 * next catch-up (Simulated ERP). Ends on the deduction record. Starts on DSP-2026-031.
 */
export async function settleAsAnalyst(page: Page, { navigate = true }: From = {}): Promise<void> {
  await resolveAsAnalyst(page, { navigate });
  await closeProofRework(page);
  await approvePostingAsFinance(page);
  await completeErpOnCatchUp(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
}

/** Act 3: the Worker's re-check passes and Rania returns Summer Chill to finance review; the round parks for posting. */
export async function closeProofRework(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=trade#/trade/execution/PRM-2026-0142");
  const arm = page.getByRole("region", { name: "Proof rework", exact: true });
  await expect(arm.getByRole("region", { name: "Exception Queue Worker re-check: Proof rework" })).toContainText("Re-check passes");
  await arm.getByRole("button", { name: "Return to finance review" }).click();
  await expect(page.getByRole("region", { name: "Saved" })).toContainText("Proof rework closed · now at Posting approval");
}

/** Act 3: Arjun approves Round 2's posting, four documents, AED 421,400; the Simulated ERP posts it. */
export async function approvePostingAsFinance(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=finance#/finance/posting/PRM-2026-0142");
  const post = page.getByRole("region", { name: "Posting approval: Summer Chill" });
  await expect(post.getByRole("list", { name: "Documents to post" }).getByRole("listitem")).toHaveCount(4);
  await post.getByRole("button", { name: "Approve posting · AED 421,400" }).click();
  await expect(post.getByRole("region", { name: "Decision recorded" })).toContainText("Posted to the Simulated ERP · now at ERP posting");
}

/** Act 3: the ERP references return on the next catch-up; the Settler's watch completes ERP posting (Simulated ERP). */
export async function completeErpOnCatchUp(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=finance#/finance/erp");
  await page.getByRole("listitem", { name: "Awaiting ERP references: Summer Chill" }).getByRole("button", { name: "Run the Settler's watch now" }).click();
  await expect(page.getByRole("region", { name: "ERP update" })).toContainText("completed ERP posting on 1 activity (Simulated ERP)");
}

/** Act 4, Daniel: Halden accepts Summer Chill's proof at principal acceptance (the pack follows). */
export async function acceptProofAsPrincipal(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=principal#/principal/proof/PRM-2026-0142");
  const proof = page.getByRole("region", { name: "Proof acceptance: Summer Chill" });
  await expect(proof.getByText("posted AED 444,200", { exact: false })).toBeVisible();
  // story-05: the pack says how many verified photos there are and shows all of them on request, never a silent nine.
  const photos = page.getByRole("list", { name: "Verified shelf photos" });
  // On the story's path Faisal's Motor City photo is verified too: 12, as Execution & proof says.
  await expect(page.getByText("12 verified photos; showing 9")).toBeVisible();
  await expect(photos.getByRole("listitem")).toHaveCount(9);
  await page.getByRole("button", { name: "Show all 12 verified photos" }).click();
  await expect(photos.getByRole("listitem")).toHaveCount(12);
  for (const store of ["Palmgate Motor City", "Palmgate Al Ain", "Palmgate Ras Al Khaimah"]) await expect(photos).toContainText(store);
  await proof.getByRole("button", { name: "Accept the proof" }).click();
  await expect(proof.getByRole("region", { name: "Decision recorded" })).toContainText("Accepted · now at Review");
}

/** Act 9, on Ramadan's Execution & proof record: Joel's Al Barsha photo is on its line (old price tag), 12 of 14 photo lines proven. */
export async function expectProofOnTheLine(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 2, name: /Execution and proof: Ramadan Hydration 2027/ })).toBeVisible();
  await expect(page.getByLabel("Shelf proof on the lines")).toContainText("Verified shelf photos on 12 of 14 photo lines");
  await expect(page.getByLabel("Proof at the shelf for Palmgate Al Barsha")).toContainText("No verified shelf photo yet · 4 Mar 2027, 10:40 by Joel Fernandes: Old price tag");
  await expect(page.getByLabel("Proof at the shelf for Palmgate Deira")).toContainText("1 verified shelf photo · latest 4 Mar 2027, 08:50 by Joel Fernandes (simulated field activity)");
  await expect(page.getByLabel("Proof at the shelf for Palmgate Mirdif")).toContainText("No verified shelf photo yet");
}

/** Act 6, the short way: Rania fixes the two targets on the builder's review step (the save re-tags L1), then submits Ramadan. */
export async function submitRamadan(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=review");
  const review = page.getByRole("region", { name: "Step 6 of 6: Review & submit" });
  await review.getByLabel("Sell-out target for Palmgate Al Ain, cases").fill("600");
  await review.getByLabel("Sell-out target for Palmgate Ras Al Khaimah, cases").fill("600");
  await review.getByRole("button", { name: "Save fixes" }).click();
  await expect(review.getByText(/Saved to the demo data/).first()).toBeVisible();
  await review.getByRole("button", { name: "Submit · AED 610,000" }).click();
  await expect(review.getByRole("region", { name: "Submitted" })).toContainText("Sent to funds review");
}

/** Act 7, Arjun: approve funds review with a note; Ramadan goes to Farah Mansour at level 1. */
export async function approveFundsStep(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=finance#/finance/approvals/PRM-2027-0007");
  const decision = page.getByRole("region", { name: "Funds decision: Ramadan Hydration 2027" });
  await decision.getByRole("radio", { name: /Approve with note/ }).check();
  await decision.getByRole("button", { name: "Start from the facts" }).click();
  await decision.getByRole("button", { name: "Approve with note · AED 610,000" }).click();
  await expect(decision.getByRole("region", { name: "Decision recorded" })).toContainText("Funds approved · now with Farah Mansour, Key Account Lead");
}

/** Act 7, the levels: Farah approves level 1, the presenter fast-forwards levels 2 and 3, Tariq approves level 4. Ramadan waits on Halden. */
export async function approveLevels(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=approver#/approver/decisions/PRM-2027-0007");
  const brief = page.getByRole("region", { name: "Level decision: Ramadan Hydration 2027" });
  await brief.getByRole("button", { name: "Approve level 1 · AED 610,000" }).click();
  await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("Level 1 approved · now with Khalid Nasser, Sales Manager (level 2)");
  await brief.getByRole("button", { name: "Fast-forward levels 2 and 3" }).click();
  await expect(brief.getByRole("region", { name: "Level 4 · Commercial Director" })).toBeVisible();
  await brief.getByRole("button", { name: "Approve level 4 · AED 610,000" }).click();
  await expect(brief.getByRole("region", { name: "Decision recorded" })).toContainText("Level 4 approved · now with Daniel Brooks for principal approval");
}

/** Act 7, Daniel: the principal approves after the internal chain. Ramadan is approved and its agreement can issue. */
export async function approveAsPrincipal(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=principal#/principal/approvals/PRM-2027-0007");
  const detail = page.getByRole("region", { name: "Principal approval: Ramadan Hydration 2027" });
  await detail.getByRole("button", { name: "Approve · AED 610,000" }).click();
  await expect(detail.getByRole("region", { name: "Decision recorded" })).toContainText("Approved · now at Approved: agreement issued");
}

/** Act 7, the short way: funds review, the four levels and the principal. Ramadan is approved (legacy stage publish). */
export async function approveRamadan(page: Page): Promise<void> {
  await approveFundsStep(page);
  await approveLevels(page);
  await approveAsPrincipal(page);
}

/**
 * The demo clock's fast-forward (the presenter control in 2F): "now" moves, the world does not. The clock reads it at
 * load, so the page reloads (a hash-only goto would keep the old clock).
 */
export async function fastForwardDemoClock(page: Page, ms: number): Promise<void> {
  await page.evaluate((v) => window.localStorage.setItem("pg.demo.fastForwardMs", String(v)), ms);
  await page.reload();
}

/** Act 8, Rania: generate Ramadan's trade terms and send them to Faisal. Starts on the promotion's Terms tab. */
export async function sendRamadanTerms(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=trade#/trade/promotions/PRM-2027-0007?tab=terms");
  const panel = page.getByRole("region", { name: "Trade terms" });
  await panel.getByRole("button", { name: "Generate trade terms" }).click();
  await panel.getByRole("button", { name: "Send to Palmgate Hypermarkets" }).click();
  await expect(panel).toContainText("waiting on Faisal Qureshi at Palmgate Hypermarkets");
}

/** Act 8, Faisal: accept the terms and commit the gondola ends. Ramadan is Scheduled. */
export async function acceptTermsAsRetailer(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=retail#/retail/terms/TT-2027-0007");
  await page.getByLabel("Gondola-end slots you commit").fill("Gondola end in all 14 stores for the 4 weeks from 8 Feb 2027");
  await page.getByRole("button", { name: "Accept terms and commit slots" }).click();
  await expect(page.getByRole("region", { name: "Terms accepted" })).toContainText("Ramadan Hydration 2027 is Scheduled");
}

/** Act 8, the short way: Rania generates and sends Ramadan's terms, Faisal accepts them and commits the slots. Ramadan is Scheduled. */
export async function acceptRamadanTerms(page: Page): Promise<void> {
  await sendRamadanTerms(page);
  await acceptTermsAsRetailer(page);
}
