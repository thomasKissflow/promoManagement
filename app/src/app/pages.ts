import type { ComponentType, LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". Plans 2D–2G add entries, e.g.
 *   "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit"))
 * A missing entry renders the honest placeholder inside the real shell.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {};
