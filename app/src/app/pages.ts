import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard")),
  "retail/desk": lazy(() => import("@/screens/retail/RetailDesk")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputes"))
};

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputeRecord")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputeRecord"))
};
