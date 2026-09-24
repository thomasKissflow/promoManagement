// Theme preference: light first (DESIGN-DIRECTION §3). "system" follows prefers-color-scheme.
export type ThemePref = "light" | "dark" | "system";
const KEY = "pg.theme";

export function readThemePref(): ThemePref {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "light" || v === "dark" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
}

export function applyThemePref(pref: ThemePref): void {
  const el = document.documentElement;
  if (pref === "system") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", pref);
  try {
    window.localStorage.setItem(KEY, pref);
  } catch {
    // Storage can be blocked (private window, Kissflow iframe); the choice then lasts for this page only.
  }
}

export function nextThemePref(pref: ThemePref): ThemePref {
  return pref === "light" ? "dark" : pref === "dark" ? "system" : "light";
}
