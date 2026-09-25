// Storyline beats shared by the act specs (product/STORYLINE.md, Acts 1–4). Each act spec starts from a fresh
// browser context, so later acts replay the earlier beats through the UI first.
import { expect, type Page } from "@playwright/test";

/** Act 2: Mariam drafts and sends the dispute on DN-PG-2291 (36,000 gate hold + 22,800 duplicate). */
export async function raiseAct2Disputes(page: Page): Promise<void> {
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await page.getByRole("button", { name: "Draft dispute · AED 58,800" }).click();
  await page.getByRole("button", { name: "Send to Palmgate Hypermarkets · AED 58,800" }).click();
  await expect(page.getByRole("region", { name: "Dispute sent" })).toBeVisible();
}

/** Act 3, Faisal's side: concede two stores, send a photo for Motor City, accept the duplicate. */
export async function replyAsRetailer(page: Page): Promise<void> {
  await page.goto("/?as=retail#/retail/disputes/DSP-2026-031");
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

/** Act 3, Mariam's side: confirm the display on Faisal's photo, resolve both disputes, approve the settlement. */
export async function settleAsAnalyst(page: Page): Promise<void> {
  await page.goto("/?as=claims#/claims/disputes/DSP-2026-031");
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

/** Act 6, the short way: Rania fixes the two targets and the agreement on the builder's review step, then submits Ramadan. */
export async function submitRamadan(page: Page): Promise<void> {
  await page.goto("/?as=trade#/trade/new/PRM-2027-0007?step=review");
  const review = page.getByRole("region", { name: "Step 6 of 6: Review & submit" });
  await review.getByLabel("Sell-out target for Palmgate Al Ain, cases").fill("600");
  await review.getByLabel("Sell-out target for Palmgate Ras Al Khaimah, cases").fill("600");
  await review.getByRole("button", { name: "Save fixes" }).click();
  await expect(review.getByText(/Saved to the demo data/)).toBeVisible();
  await review.getByRole("button", { name: "Submit for funds approval · AED 610,000" }).click();
  await expect(review.getByRole("region", { name: "Submitted" })).toContainText("Sent to funds approval");
}
