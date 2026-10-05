import { expect, test } from "@playwright/test";
import { formatAed } from "../src/lib/format";
import { atDesignInstant, trackErrors } from "./helpers";
import { acceptProofAsPrincipal, act2OnTheSpine, replyAsRetailer, settleAsAnalyst } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

// The pack is Summer Chill's posted rounds (D54, N8): Round 1 22,800 (pre-rebase) + Round 2 421,400 (277,400 price-off +
// 132,000 display proven + 12,000 accepted on Faisal's photo) = 444,200. Halden accepts the proof first (ACT.P_ACCEPT).
const PACK = formatAed(22_800 + 421_400);

test("Act 4 · Show me what my support bought: the Principal Reporter's pack, submitted, confirmed, statement issued, payment recorded", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await act2OnTheSpine(page);
  await replyAsRetailer(page);
  await settleAsAnalyst(page);
  await acceptProofAsPrincipal(page);

  // The Principal Reporter built the pack: spend by mechanic, 100% of spend with evidence, photos per store, uplift.
  await page.goto("/?as=claims#/claims/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Draft/ }).click();
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText(PACK);
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText("100%");
  await expect(page.getByRole("region", { name: "Spend by mechanic" })).toContainText("Display support");
  const gallery = page.getByRole("region", { name: "Evidence by store" });
  await gallery.getByRole("button", { name: /^Show all \d+ photos$/ }).click();
  await expect(gallery.getByText("Palmgate Motor City")).toBeVisible();
  await expect(page.getByRole("region", { name: "Sell-out uplift" })).toContainText("Summer Chill");
  await expect(page.getByRole("region", { name: /What the support bought · written at the time of drafting/ })).toBeVisible();
  // Mariam submits it.
  await page.getByRole("button", { name: `Submit to Halden Beverages · ${PACK}` }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();

  // Daniel reviews it in his view and confirms; a statement of account is generated; a payment proof is uploaded.
  await page.goto("/?as=principal#/");
  await expect(page).toHaveURL(/#\/principal\/overview$/);
  await page.getByRole("region", { name: "Claim packs awaiting your confirmation" }).getByRole("link", { name: /Summer Chill/ }).click();
  await page.getByRole("button", { name: `Confirm ${PACK}` }).click();
  await expect(page.getByRole("region", { name: "Statement of account" })).toContainText("SOA-2026-014");
  await page.getByLabel("Payment reference").fill("HB-PAY-90117");
  await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await page.goto("/?as=principal#/principal/overview");
  await expect(page.getByRole("region", { name: "Claim packs awaiting your confirmation" })).toContainText("Nothing to confirm");
  expect(errors).toEqual([]);
});
