// Rebase Phase 5 side trip (T5.2; design §2.8, §2.9): agreement → monthly accrual → rebate settlement. Tariq approves
// Halden × Dunefresh at level 2, Daniel approves it for Halden (Active), the Rebate Accruer (Rules) accrues July and
// August, Mariam sends August to posting approval, Arjun posts it, the simulated ERP references complete it, and
// Halden's rebate statement shows it. Plus the builder's gate and submit, and the screens at 390px. Demo data, at the
// design instant, and the side trip once more on 20 Oct 2026 (past a month end: the periods follow the shift, D144).
import { expect, test, type Page } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

const FITS = { overflowing: [], mainOverflows: false };

/** The side trip; `months` are the two ended months Dunefresh falls due for (the earlier in band 1, the later in band 2). */
async function sideTrip(page: Page, [earlier, later]: [string, string]): Promise<void> {
  const errors = trackErrors(page);
  await page.goto("/?as=approver#/approver/decisions");
  const approvals = page.getByRole("region", { name: "Agreement approvals · 1" });
  const card = approvals.getByRole("listitem", { name: "Agreement Halden × Dunefresh trade agreement 2026–27" });
  await expect(card).toContainText("Approval level 2", { timeout: 15_000 });
  await expect(card).toContainText("Salma Rashed");
  await card.getByRole("button", { name: "Approve at level 2" }).click();
  await expect(page.getByRole("region", { name: "Agreement decision recorded" })).toContainText("is now at Principal approval");

  await page.goto("/?as=principal#/principal/approvals");
  const mine = page.getByRole("region", { name: "Agreements awaiting you · 1" });
  await mine.getByRole("button", { name: "Approve the agreement" }).click({ timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Agreement decision recorded" })).toContainText("Active: the Rebate Accruer accrues it from here");

  await page.goto("/?as=finance#/finance/rebates");
  const accruer = page.getByRole("region", { name: "Rebate Accruer" });
  await expect(accruer).toContainText(`AGR-HAL-DUN-001 ${earlier}, AGR-HAL-DUN-001 ${later}`, { timeout: 15_000 });
  await accruer.getByRole("button", { name: "Run the Accruer now" }).click();
  await expect(page.getByRole("region", { name: "Accruer result" })).toContainText(`opened REB-2026-0004 for AGR-HAL-DUN-001 ${earlier}, REB-2026-0005 for AGR-HAL-DUN-001 ${later} at Finance review`);
  const board = page.getByRole("region", { name: "Settlements by stage" });
  await expect(board.getByRole("button", { name: "Open REB-2026-0005" })).toContainText(later);

  await page.goto("/?as=claims#/claims/rebates/REB-2026-0005");
  const detail = page.getByRole("region", { name: "Rebate settlement REB-2026-0005" });
  await expect(detail.getByRole("table", { name: "Accrual rows" })).toContainText("Volume rebate · 2%", { timeout: 15_000 });
  await expect(detail.getByRole("list", { name: "Rebate posting documents" })).toContainText("Customer credit note");
  await detail.getByRole("button", { name: "Send to posting approval" }).click();
  await expect(detail.getByRole("status")).toContainText("REB-2026-0005 is at Posting approval");

  await page.goto("/?as=finance#/finance/posting");
  const parked = page.getByRole("listitem", { name: "Rebate posting REB-2026-0005" });
  await expect(parked).toContainText("Parked (Simulated ERP)", { timeout: 15_000 });
  await parked.getByRole("button", { name: "Approve and post" }).click();
  await expect(page.getByRole("region", { name: "Rebate posting recorded" })).toContainText("REB-2026-0005 posted to the Simulated ERP: SIM-CN-REB-2026-0005-A1");

  await page.goto("/?as=finance#/finance/erp");
  const awaiting = page.getByRole("listitem", { name: "Rebate awaiting ERP references: REB-2026-0005" });
  await awaiting.getByRole("button", { name: "Complete ERP posting" }).click({ timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Rebate ERP update" })).toContainText("REB-2026-0005: Simulated ERP references returned: completed, 3 accruals settled.");

  await page.goto("/?as=principal#/principal/rebates");
  const statement = page.getByRole("table", { name: "Rebate statement for AGR-HAL-DUN-001" });
  await expect(statement.getByRole("row", { name: new RegExp(later) })).toContainText("Completed", { timeout: 15_000 });
  await expect(statement.getByRole("row", { name: new RegExp(earlier) })).toContainText("Finance review");
  expect(errors).toEqual([]);
}

test.describe("at the design instant", () => {
  test.beforeEach(async ({ page }) => atDesignInstant(page));

  test("agreement → monthly accrual → rebate settlement, through to the principal's statement", async ({ page }) => sideTrip(page, ["Jul 2026", "Aug 2026"]));

  test("the agreement builder: the gate refuses overlapping bands; a valid draft submits to level 1 with routing named", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/?as=finance#/finance/agreements/new");
    const gate = page.getByRole("region", { name: "Draft gate" });
    await expect(gate).toContainText("Ready: dates, terms and bands are valid.", { timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Routing preview" })).toContainText("Level 1: Salma Rashed");
    const band2 = page.getByRole("listitem", { name: /^Term 3:/ });
    await band2.getByLabel("From (inclusive), AED").fill("1200000");
    await expect(gate).toContainText("bands 1 and 2 overlap");
    await expect(page.getByRole("button", { name: "Submit for approval" })).toBeDisabled();
    await band2.getByLabel("From (inclusive), AED").fill("1500000");
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(page).toHaveURL(/#\/finance\/agreements\/AGR-HAL-SOU-001$/);
    await expect(page.getByRole("list", { name: "Approvals of record" })).toContainText("Salma Rashed");
    await expect(page.getByText("Approval level 1").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("agreements, the record and rebates fit at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/?as=finance#/finance/agreements", "/?as=finance#/finance/agreements/AGR-HAL-PAL-001", "/?as=finance#/finance/rebates/REB-2026-0002", "/?as=principal#/principal/rebates"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible({ timeout: 15_000 });
      expect(await expectFits(page), path).toEqual(FITS);
    }
  });
});

test.describe("on 20 Oct 2026, past a month end (D144)", () => {
  test.beforeEach(async ({ page }) => page.clock.setFixedTime(new Date("2026-10-20T10:00:00+04:00")));

  test("Palmgate runs from July with October next to accrue, and the side trip falls due for August and September", async ({ page }) => {
    await page.goto("/?as=finance#/finance/agreements/AGR-HAL-PAL-001");
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("main")).toContainText("Runs1 Jul 2026 – 30 Jun 2027");
    await expect(page.getByRole("main")).toContainText("Next accrual 1 Nov 2026");
    await sideTrip(page, ["Aug 2026", "Sep 2026"]);
  });
});
