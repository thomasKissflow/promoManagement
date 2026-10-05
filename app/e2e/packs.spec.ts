import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the analyst submits the Principal Reporter's draft; the brand owner confirms it and records the payment", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Draft/ }).click();
  await expect(page.getByRole("region", { name: /What the support bought · written at the time of drafting/ })).toBeVisible();
  await page.getByRole("button", { name: /^Submit to Halden Beverages · AED/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();

  await page.goto("/?as=principal#/principal/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Awaiting confirmation/ }).click();
  await expect(page).toHaveURL(/#\/principal\/claim-packs\/CP-2026-014$/);
  await page.getByRole("button", { name: /^Confirm AED/ }).click();
  await expect(page.getByRole("region", { name: "Statement of account" })).toContainText("SOA-2026-014");
  await page.getByLabel("Payment reference").fill("HB-PAY-90117");
  await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90117.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/reference HB-PAY-90117/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("the brand owner never sees a draft pack", async ({ page }) => {
  await page.goto("/?as=principal#/principal/claim-packs/CP-2026-014");
  await expect(page.getByText("Claim pack CP-2026-014 was not found")).toBeVisible();
  await page.goto("/?as=principal#/principal/claim-packs");
  await expect(page.getByRole("row", { name: /CP-2026-014/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /^Open CP-2026-011, Paid/ })).toBeVisible();
});

test("keyboard: the brand owner opens a pack from the list with Enter and can dispute part of it", async ({ page }) => {
  await page.goto("/?as=claims#/claims/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: /^Submit to Halden Beverages/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await page.goto("/?as=principal#/principal/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Dispute part of it" }).click();
  await page.getByLabel("Amount you dispute (AED)").fill("12000");
  await page.getByLabel("What is wrong").fill("Motor City has no display photo in the pack.");
  await page.getByRole("button", { name: "Send the dispute" }).click();
  await expect(page.getByText(/Halden Beverages disputed part of this pack/)).toBeVisible();
});

test("a pack the brand owner disputed in the demo is resolved by the analyst on the pack, then confirmed and paid at what is due", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: /^Submit to Halden Beverages/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await page.goto("/?as=principal#/principal/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: "Dispute part of it" }).click();
  await page.getByLabel("Amount you dispute (AED)").fill("12000");
  await page.getByLabel("What is wrong").fill("Motor City has no display photo in the pack.");
  await page.getByRole("button", { name: "Send the dispute" }).click();
  await expect(page.getByText(/Halden Beverages disputed part of this pack/)).toBeVisible();

  // The Claims Analyst resolves it on the pack record: a rules proposal, then the split she decides.
  await page.goto("/?as=claims#/claims/claim-packs/CP-2026-014");
  const next = page.getByRole("region", { name: "Next step" });
  await expect(next).toContainText("Halden Beverages disputes AED 12,000 of this pack");
  await expect(next).toContainText("Motor City has no display photo in the pack.");
  await expect(next).toContainText("Proposed by rules");
  await next.getByLabel(/^Upheld/).fill("10000");
  await next.getByLabel(/^Conceded/).fill("2000");
  await next.getByRole("button", { name: "Resolve: AED 10,000 upheld, AED 2,000 conceded" }).click();
  await expect(next).toContainText(/With Halden Beverages for confirmation of AED [\d,]+, after AED 2,000 conceded in the dispute\./);

  // The brand owner confirms what is due, and pays it.
  await page.goto("/?as=principal#/principal/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: /^Confirm AED/ }).click();
  const statement = page.getByRole("region", { name: "Statement of account" });
  await expect(statement).toContainText("Conceded in the dispute");
  await expect(statement).toContainText("−AED 2,000");
  await page.getByLabel("Payment reference").fill("HB-PAY-90118");
  await page.getByLabel("Payment proof").setInputFiles({ name: "HB-PAY-90118.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/reference HB-PAY-90118/)).toBeVisible();
  expect(errors).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`claim packs fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ["/?as=claims#/claims/claim-packs", "/?as=claims#/claims/claim-packs/CP-2026-014", "/?as=principal#/principal/claim-packs"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await expect(page.getByRole("status")).toHaveCount(0);
      expect(await expectFits(page), url).toEqual({ overflowing: [], mainOverflows: false });
    }
  });
}

// ── On the new spine (rebase T3.4-12, fix-1 spec-07): the pack reads the activities' posted rounds (D54, D94) ─────────
test("Summer Chill's draft pack reads its posted rounds: Round 1 (pre-rebase) 22,800 before Act 3, live from the posting sets", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/claim-packs");
  await page.getByRole("row", { name: /^Open CP-2026-014, Draft/ }).click();
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText("AED 22,800");
  await expect(page.getByRole("region", { name: "Pack figures" })).toContainText("Posted rounds, computed now (1)");
  const rounds = page.getByRole("list", { name: "Posted rounds in this pack" });
  await expect(rounds).toContainText("Summer Chill · Round 1");
  await expect(rounds).toContainText("Pre-rebase");
  expect(errors).toEqual([]);
});
