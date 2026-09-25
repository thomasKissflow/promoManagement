import type { Page } from "@playwright/test";

/** Collects console errors and uncaught page errors for the whole test. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/** Elements painting past the right edge, skipping those inside a container that opts in with data-scroll-x (master.md §7.5). */
export async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad: string[] = [];
    document.querySelectorAll("*").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) return;
      let p: Element | null = el.parentElement;
      let contained = false;
      while (p !== null && p !== document.body) {
        if (p.hasAttribute("data-scroll-x")) {
          contained = true;
          break;
        }
        p = p.parentElement;
      }
      if (!contained) bad.push(`${el.tagName}.${String((el as HTMLElement).className)} → ${Math.round(r.right)}`);
    });
    return bad;
  });
}

/** True if any `main` element's content is wider than its box — the shell clips overflow, so a page-level walk alone can pass vacuously. */
export async function mainOverflows(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    return Array.from(document.querySelectorAll("main")).some((m) => m.scrollWidth > m.clientWidth + 1);
  });
}

/** The seed world's design instant. Story specs pin the browser clock here so the world offset is 0 and "overnight" is last night. */
export const DESIGN_NOW = "2026-09-24T09:00:00+04:00";

/**
 * Pins Date.now() in the page to the design instant (timers keep running). Without it a run between 00:00 and
 * 06:00 Dubai time would see the overnight agent runs in the future (plan 2B, notes for the controller).
 */
export async function atDesignInstant(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date(DESIGN_NOW));
}

async function measureFit(page: Page): Promise<{ overflowing: string[]; mainOverflows: boolean }> {
  return { overflowing: await overflowingElements(page), mainOverflows: await mainOverflows(page) };
}

/**
 * Everything that must hold for a 2D screen at one width: nothing paints past the edge and main never scrolls sideways.
 * It measures once the layout has settled: after a resize the shells re-render from a media-query event, and a check
 * that lands in between reads the old layout at the new width (the act9 390px flake). Fonts load first, then a real
 * overflow has a second to go away; one that stays is returned as it is.
 */
export async function expectFits(page: Page): Promise<{ overflowing: string[]; mainOverflows: boolean }> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  let fit = await measureFit(page);
  for (let i = 0; i < 20 && (fit.overflowing.length > 0 || fit.mainOverflows); i += 1) {
    await page.waitForTimeout(50);
    fit = await measureFit(page);
  }
  return fit;
}
