import { isRoleKey, type RoleKey } from "./roles";

/** ?as=<role> wins (deep links, tests), then the stored role, then the Executive cockpit. */
export function initialRole(search: string, stored: string | null): RoleKey {
  const fromUrl = new URLSearchParams(search).get("as");
  if (isRoleKey(fromUrl)) return fromUrl;
  if (isRoleKey(stored)) return stored;
  return "executive";
}

/**
 * Presenter mode shows the role switcher, guided demo and gallery. Standalone dev: on. Inside the Kissflow
 * iframe: off, until Phase 6 adds the kf.app.getRoles() dev-runtime probe (master.md §6.7). ?dev=1/0 overrides.
 */
export function presenterMode(inIframe: boolean, search: string): boolean {
  const dev = new URLSearchParams(search).get("dev");
  if (dev === "1") return true;
  if (dev === "0") return false;
  return !inIframe;
}
