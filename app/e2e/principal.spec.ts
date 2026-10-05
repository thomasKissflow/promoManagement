import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";
import { act2OnTheSpine, replyAsRetailer, settleAsAnalyst } from "./story";

test.beforeEach(async ({ page }) => atDesignInstant(page));

test("the principal overview shows what Halden's support bought, from its side", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=principal#/");
  await expect(page).toHaveURL(/#\/principal\/overview$/);
  await expect(page.getByRole("heading", { level: 2, name: "What your support bought" })).toBeVisible();
  const figures = page.getByRole("region", { name: "Your figures" });
  for (const label of ["Support granted", "Committed to promotions", "Claimed from you", "Paid", "Spend with evidence"]) await expect(figures.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your envelopes" })).toContainText("Halden FY27 H1 Support");
  await expect(page.getByRole("region", { name: "Return by mechanic" })).toContainText("incremental cases per AED 1,000");
  await expect(page.getByRole("list", { name: "Verified shelf photos" }).getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Claim packs awaiting your confirmation" })).toContainText("Nothing to confirm");
  expect(errors).toEqual([]);
});

test("keyboard: a submitted pack waits on the overview and opens with Enter", async ({ page }) => {
  await page.goto("/?as=claims#/claims/claim-packs/CP-2026-014");
  await page.getByRole("button", { name: /^Submit to Halden Beverages/ }).click();
  await expect(page.getByText("Amount fixed at submission")).toBeVisible();
  await page.goto("/?as=principal#/principal/overview");
  const link = page.getByRole("region", { name: "Claim packs awaiting your confirmation" }).getByRole("link", { name: /Summer Chill/ });
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/principal\/claim-packs\/CP-2026-014$/);
});

for (const width of [1280, 390]) {
  test(`the principal overview fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?as=principal#/principal/overview");
    await expect(page.getByRole("region", { name: "Your envelopes" }).getByText("Halden FY27 H1 Support")).toBeVisible();
    expect(await expectFits(page)).toEqual({ overflowing: [], mainOverflows: false });
  });
}

// ── On the new spine (rebase T3.4-05, fix-1 spec-07): the principal's Proof acceptance and the route preview ─────────
test("Proof acceptance: nothing waits on the seed; after Act 3 Summer Chill waits with the lines and the posted rounds agreeing at 444,200, Halden's own documents only, and the route shown before a dispute is sent", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await page.goto("/?as=principal#/principal/proof");
  await expect(page.getByText("No posted activity waits on you.")).toBeVisible();
  await act2OnTheSpine(page);
  await replyAsRetailer(page);
  await settleAsAnalyst(page);
  await page.goto("/?as=principal#/principal/proof/PRM-2026-0142");
  const proof = page.getByRole("region", { name: "Proof acceptance: Summer Chill" });
  // The line claims follow the concession (D88 closed): claimed on the lines = posted.
  await expect(proof).toContainText(/claimed on the lines AED 444,200(\.00)? · posted AED 444,200/);
  const docs = proof.getByRole("list", { name: "Posted documents" });
  await expect(docs).toContainText("Customer credit note");
  await expect(docs).not.toContainText("Distributor share");
  await expect(docs).not.toContainText("Margin adjustment");
  await proof.getByRole("radio", { name: "Dispute it" }).check();
  await proof.getByLabel("Reason").selectOption({ label: "Pricing Issue" });
  await expect(proof.getByText(/^Reviewed by the initiator \(.+\), then back to you\./)).toBeVisible();
  expect(errors).toEqual([]);
});
