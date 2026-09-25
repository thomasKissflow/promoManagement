import { isRoleKey, type RoleKey } from "./roles";

/** ?as=<role> wins (deep links, tests), then the stored role, then the Executive cockpit. */
export function initialRole(search: string, stored: string | null): RoleKey {
  const fromUrl = new URLSearchParams(search).get("as");
  if (isRoleKey(fromUrl)) return fromUrl;
  if (isRoleKey(stored)) return stored;
  return "executive";
}

/** Where the presenter's own choice is kept (Alt+Shift+P toggles it; see session.tsx). */
export const PRESENTER_KEY = "pg.presenter";

/**
 * Presenter mode shows the role switcher, guided demo, data switch and gallery. Standalone dev: on. Inside the
 * Kissflow iframe: off for a real user; session.tsx turns it on when the kf.app.getRoles() dev-runtime probe answers
 * (master.md §6.7). ?dev=1/0 overrides everything, then the presenter's stored choice ("1" on, "0" off).
 */
export function presenterMode(inIframe: boolean, search: string, stored: string | null = null): boolean {
  const dev = new URLSearchParams(search).get("dev");
  if (dev === "1") return true;
  if (dev === "0") return false;
  if (stored === "1") return true;
  if (stored === "0") return false;
  return !inIframe;
}

/** Whether the dev-runtime probe may decide: only inside a frame, with no ?dev= and no stored choice. */
export function probeDecides(inIframe: boolean, search: string, stored: string | null): boolean {
  return inIframe && new URLSearchParams(search).get("dev") === null && stored !== "1" && stored !== "0";
}

/** Alt+Shift+P, the presenter's own toggle (by key position, so the Mac's Option characters don't matter). */
export function isPresenterChord(e: { code: string; altKey: boolean; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): boolean {
  return e.code === "KeyP" && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey;
}
