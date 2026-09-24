import { findPage, isRoleKey } from "./roles";

/** Registry keys that don't name a real nav page ("role/slug"). Catches typos in PAGES and RECORD_PAGES. */
export function registryKeyErrors(keys: string[]): string[] {
  return keys.filter((key) => {
    const [role, slug, ...rest] = key.split("/");
    return rest.length > 0 || !isRoleKey(role) || findPage(role, slug ?? "") === undefined;
  });
}
