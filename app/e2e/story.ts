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

/** Act 3, Mariam's side: confirm the display on Faisal's photo, resolve both disputes, approve the settlement. Starts on DSP-2026-031. */
export async function settleAsAnalyst(page: Page, { navigate = true }: From = {}): Promise<void> {
  if (navigate) await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
  await page.getByLabel("What you checked").fill("Gondola end with the promotion banner and the 1.5L range visible");
  await page.getByRole("button", { name: "Display is present" }).click();
  await page.getByRole("button", { name: "Resolve: AED 24,000 recovered, AED 12,000 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-032");
  await page.getByRole("button", { name: "Resolve: AED 22,800 recovered, AED 0 accepted" }).click();
  await expect(page.getByRole("region", { name: "Outcome" })).toBeVisible();
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Approve settlement of AED 144,000" }).click();
  await expect(page.getByText(/Saved to the demo data/)).toBeVisible();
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
