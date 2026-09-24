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

/** Elements painting past the right edge, skipping those inside their own scroll container (master.md §7.5). */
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
        if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) {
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
