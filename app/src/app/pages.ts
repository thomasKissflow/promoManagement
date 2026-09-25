import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Screen registry keyed "role/slug". A missing entry renders the honest placeholder inside the real shell.
 * registry.test.ts checks every key names a real nav page.
 */
const ClaimPacks = lazy(() => import("@/screens/packs/ClaimPacks"));
const Reviews = lazy(() => import("@/screens/trade/Reviews"));
const Builder = lazy(() => import("@/screens/trade/Builder"));
const Approvals = lazy(() => import("@/screens/finance/Approvals"));
const Decisions = lazy(() => import("@/screens/approver/Decisions"));
const RetailTerms = lazy(() => import("@/screens/retail/Terms"));
const RetailReadiness = lazy(() => import("@/screens/retail/Readiness"));
const FieldCapture = lazy(() => import("@/screens/field/Capture"));
const Settlements = lazy(() => import("@/screens/settlements/Settlements"));

export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard")),
  "retail/desk": lazy(() => import("@/screens/retail/RetailDesk")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputes")),
  "retail/terms": RetailTerms,
  "retail/readiness": RetailReadiness,
  "claims/claim-packs": ClaimPacks,
  "principal/overview": lazy(() => import("@/screens/principal/Overview")),
  "principal/claim-packs": ClaimPacks,
  "trade/workspace": lazy(() => import("@/screens/trade/Workspace")),
  "trade/calendar": lazy(() => import("@/screens/trade/Calendar")),
  "trade/reviews": Reviews,
  "trade/new": Builder,
  "finance/funds": lazy(() => import("@/screens/finance/FundsControl")),
  "finance/approvals": Approvals,
  "approver/decisions": Decisions,
  "trade/execution": lazy(() => import("@/screens/trade/Execution")),
  "field/today": lazy(() => import("@/screens/field/Today")),
  "field/capture": FieldCapture,
  "admin/agents": lazy(() => import("@/screens/admin/AgentConsole")),
  "admin/ai": lazy(() => import("@/screens/admin/AiSettings")),
  "admin/integrations": lazy(() => import("@/screens/admin/Integrations")),
  "claims/settlements": Settlements,
  "retail/credit-notes": Settlements
};

/** Presenter-only developer routes (App.tsx mounts them behind PresenterOnly). */
export const DEV_PATHS = ["/dev/gallery", "/dev/data", "/dev/throw", "/dev/kf"] as const;

/**
 * Record screens keyed "role/slug": the record opened from that nav page at /:role/:slug/:id, e.g.
 *   "claims/inbox" → ClaimRecord at #/claims/inbox/DN-PG-2291. A missing entry renders the record placeholder.
 */
const ClaimRecord = lazy(() => import("@/screens/claims/ClaimRecord"));
const ClaimPackRecord = lazy(() => import("@/screens/packs/ClaimPackRecord"));
const Promotion360 = lazy(() => import("@/screens/promotion/Promotion360"));
const CreditNoteRecord = lazy(() => import("@/screens/settlements/CreditNoteRecord"));

export const RECORD_PAGES: Record<string, LazyExoticComponent<ComponentType<{ id: string }>>> = {
  "claims/inbox": ClaimRecord,
  "executive/money-trail": ClaimRecord,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputeRecord")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputeRecord")),
  "retail/terms": RetailTerms,
  "retail/readiness": RetailReadiness,
  "claims/claim-packs": ClaimPackRecord,
  "principal/claim-packs": ClaimPackRecord,
  "claims/desk": Promotion360,
  "executive/promotions": Promotion360,
  "principal/promotions": Promotion360,
  "trade/promotions": Promotion360,
  "trade/reviews": Reviews,
  "trade/new": Builder,
  "finance/funds": Promotion360,
  "approver/portfolio": Promotion360,
  "finance/approvals": Approvals,
  "approver/decisions": Decisions,
  "field/capture": FieldCapture,
  "claims/settlements": CreditNoteRecord,
  "retail/credit-notes": CreditNoteRecord,
  "admin/integrations": CreditNoteRecord
};
