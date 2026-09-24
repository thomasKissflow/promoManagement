import type { ComponentType, LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". Plans 2D–2G add entries, e.g.
 *   "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit"))
 * A missing entry renders the honest placeholder inside the real shell.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox": lazy(() => import("@/screens/claims/ClaimRecord"))   →  #/claims/inbox/DN-PG-2291
 * A missing entry renders the record placeholder.
 */
export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {};
