import { expect, test } from "@playwright/test";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

// Phase 9 lite: the simulated ERP (posting queue and the presenter's Post to ERP), the e-invoice style credit note
// with its print view, Admin · Integrations with an honest status per tile, and the in-house store map.
test.beforeEach(async ({ page }) => atDesignInstant(page));

test("Admin · Integrations: honest tiles, the simulated ERP's queue, and a presenter post that reads back", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=admin#/admin/integrations");
  await expect(page.getByRole("heading", { level: 1, name: "Integrations", exact: true })).toBeVisible();
  const figures = page.getByRole("region", { name: "Integration figures" });
  await expect(figures).toContainText("Queued for the ERP6AED 486,000 over 9 lines");

  const tile = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(tile("ERP")).toContainText("Simulated");
  await expect(tile("ERP")).toContainText("SAP S/4HANA connector on this Kissflow account");
  await expect(tile("Currency (FX)")).toContainText("Available · not used");
  await expect(tile("Currency (FX)")).toContainText("1 AED = 1 AED");
  await expect(tile("Calendar")).toContainText("Not connected");
  await expect(tile("Weather")).toContainText("Demo value");
  await expect(tile("Weather")).toContainText("×1.00");
  await expect(tile("Maps")).toContainText("Built in-house");
  await expect(tile("Maps").getByRole("img", { name: /All stores by retail partner/ })).toBeVisible();
  await expect(tile("Maps").getByRole("list", { name: "Stores by retail partner" }).getByRole("listitem")).toHaveText(["14 Palmgate Hypermarkets", "9 Dunefresh Supermarkets", "5 Souqline Cash & Carry"]);
  const connectors = page.getByRole("table", { name: /Kissflow connectors on the account/ });
  await expect(connectors.getByRole("row", { name: /SAP S\/4HANA/ })).toContainText("Available · not used");
  await expect(connectors.getByRole("row", { name: /Kissflow IDP/ })).toContainText("Not used (D21)");
  await expect(connectors.getByRole("row", { name: /Twilio/ })).toContainText("Integration-ready");
  await expect(connectors.getByRole("row", { name: /Microsoft Teams/ })).toContainText("Integration-ready");

  // The queue, oldest first; the presenter posts one and the simulated ERP answers with its document number.
  const queue = page.getByRole("region", { name: "ERP posting queue" });
  await expect(queue.getByRole("row")).toHaveCount(7);
  await expect(queue.getByRole("row").nth(1)).toContainText("CN-2026-0418");
  await expect(queue).toContainText("Presenter only");
  await queue.getByRole("row", { name: /CN-2026-0419/ }).getByRole("button", { name: "Post to ERP (simulated)" }).click();
  await expect(queue.getByRole("row")).toHaveCount(6);
  await expect(figures).toContainText("Queued for the ERP5");
  await expect(figures).toContainText("Settlement STL-2026-0319 posted as SIM-CM-2026-0319");
  await expect(tile("ERP")).toContainText("Settlement STL-2026-0319 posted as SIM-CM-2026-0319");
  expect({ at: "integrations", ...(await expectFits(page)) }).toEqual({ at: "integrations", overflowing: [], mainOverflows: false });
  expect(errors).toEqual([]);
});

// Rebase T3.4b: the deduction record no longer carries legacy settlement rows (its posting rounds show STL-2026-0318 reversed
// before posting, its credit note void and not linked). The credit note document itself is the Settlements area's, which
// still lists the legacy row (not rebuilt in T3.4b); the test opens it from there.
test("the credit note opens from the Settlements list as an e-invoice style document, posts, and prints alone", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/inbox/DN-PG-2291");
  await expect(page.getByRole("region", { name: "Posting rounds and credit notes" })).toContainText("CN-2026-0418, void");
  await page.goto("/?as=claims#/claims/settlements");
  await page.getByRole("table", { name: "Settlements with their credit notes and ERP posting" }).getByRole("link", { name: "CN-2026-0418" }).click();

  const doc = page.getByRole("article", { name: "Credit note CN-2026-0418" });
  await expect(doc).toContainText("Credit note");
  await expect(doc).toContainText("إشعار دائن");
  await expect(doc.getByRole("region", { name: "Seller" })).toContainText("Crescent Bay Distribution");
  await expect(doc.getByRole("region", { name: "Seller" })).toContainText("البائع");
  await expect(doc.getByRole("region", { name: "Buyer" })).toContainText("Palmgate Hypermarkets");
  await expect(doc.getByRole("region", { name: "Buyer" })).toContainText("Demo placeholder");
  await expect(doc.getByRole("figure", { name: "QR code placeholder, demo only" })).toContainText("QR placeholder · demo, not scannable");
  await expect(doc.getByRole("table", { name: "Credit note lines" }).getByRole("row")).toHaveCount(4);
  const totals = doc.getByRole("definition").filter({ hasText: "AED" });
  await expect(totals.last()).toHaveText("AED 277,400");
  await expect(doc).toContainText("VAT not modelled in this demo");
  await expect(doc).toContainText("ERP posting queued (simulated)");

  await page.getByRole("button", { name: "Post to ERP (simulated)" }).click();
  await expect(doc).toContainText("Posted to ERP (simulated)");
  await expect(doc).toContainText("SIM-CM-2026-0318");
  await expect(page.getByText("Saved to the demo data")).toBeVisible();
  expect({ at: "credit-note", ...(await expectFits(page)) }).toEqual({ at: "credit-note", overflowing: [], mainOverflows: false });

  // Print: the document alone; the shell, the Print button and the presenter's action stay off the paper.
  await page.emulateMedia({ media: "print" });
  await expect(doc).toBeVisible();
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(page.getByRole("navigation").first()).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Settlements lists every credit note; the retail partner sees only its own, with no ERP action", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=claims#/claims/settlements");
  const table = page.getByRole("table", { name: "Settlements with their credit notes and ERP posting" });
  await expect(table.getByRole("row", { name: /CN-2026-0401/ })).toContainText("SIM-CM-2026-0301");
  await expect(table.getByRole("row", { name: /CN-2026-0423/ })).toContainText("Queued · simulated ERP");

  await page.goto("/?as=retail#/retail/credit-notes");
  const mine = page.getByRole("table", { name: "Credit notes issued to you" });
  await expect(mine.getByRole("row", { name: /CN-2026-0418/ })).toBeVisible();
  await expect(mine.getByRole("row", { name: /CN-2026-0419/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Post to ERP (simulated)" })).toHaveCount(0);
  await mine.getByRole("link", { name: "CN-2026-0418" }).click();
  await expect(page.getByRole("article", { name: "Credit note CN-2026-0418" })).toContainText("Palmgate Hypermarkets");
  // Another partner's credit note does not open for Palmgate.
  await page.goto("/?as=retail#/retail/credit-notes/CN-2026-0419");
  await expect(page.getByText("Credit note not found")).toBeVisible();
  expect(errors).toEqual([]);
});

test("Execution draws the stores on the in-house map with a text legend, and keeps the list beside it", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/?as=trade#/trade/execution");
  const block = page.getByRole("article", { name: "Execution: Back to School Hair Care" });
  const map = block.getByRole("figure", { name: "Store map: Back to School Hair Care" });
  await expect(map.getByRole("img", { name: /Store map: Back to School Hair Care/ })).toBeVisible();
  await expect(map.getByRole("list", { name: "Stores for Back to School Hair Care: 12 verified, 1 issue, 1 not yet visited" }).getByRole("listitem")).toHaveText(["12 verified", "1 issue", "1 not yet visited"]);
  await expect(block.getByRole("region", { name: "Stores by city" }).getByRole("region", { name: "Dubai: 6 of 8 verified" })).toBeVisible();
  expect(errors).toEqual([]);
});
