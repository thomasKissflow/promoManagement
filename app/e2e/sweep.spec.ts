import { expect, test } from "@playwright/test";
import { ROLE_ORDER, ROLES } from "../src/app/roles";
import { atDesignInstant, expectFits, trackErrors } from "./helpers";

test.beforeEach(async ({ page }) => atDesignInstant(page));

// Gate (b): every nav page of all 9 roles renders at 1280 and at 390, with no console errors and nothing wider than
// the screen. Story screens and the honest placeholders alike (a placeholder is a page too).
for (const width of [1280, 390]) {
  for (const role of ROLE_ORDER) {
    const meta = ROLES[role];
    test(`${meta.label}: all ${meta.nav.length} nav pages render and fit at ${width}px`, async ({ page }) => {
      test.setTimeout(60_000);
      const errors = trackErrors(page);
      await page.setViewportSize({ width, height: 900 });
      for (const pg of meta.nav) {
        await page.goto(`/?as=${role}#/${role}/${pg.slug}`);
        await expect(page.getByRole("heading", { level: 1, name: pg.label, exact: true })).toBeVisible();
        await expect(page.locator("main h2").first()).toBeVisible();
        await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
        // No error state, page-wide or scoped to a widget (ErrorState is role="alert").
        await expect(page.locator('main [role="alert"]')).toHaveCount(0);
        expect({ page: pg.slug, ...(await expectFits(page)) }).toEqual({ page: pg.slug, overflowing: [], mainOverflows: false });
      }
      expect(errors).toEqual([]);
    });
  }
}
