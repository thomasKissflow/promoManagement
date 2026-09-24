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
