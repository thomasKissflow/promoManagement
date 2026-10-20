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
const PrincipalApprovals = lazy(() => import("@/screens/principal/Approvals"));
const RetailTerms = lazy(() => import("@/screens/retail/Terms"));
const RetailReadiness = lazy(() => import("@/screens/retail/Readiness"));
const FieldCapture = lazy(() => import("@/screens/field/Capture"));
const Settlements = lazy(() => import("@/screens/settlements/Settlements"));
const FinanceReview = lazy(() => import("@/screens/claims/FinanceReview"));
const PostingApproval = lazy(() => import("@/screens/finance/PostingApproval"));
const PrincipalProof = lazy(() => import("@/screens/principal/Proof"));
const Agreements = lazy(() => import("@/screens/agreements/Agreements"));
const Rebates = lazy(() => import("@/screens/agreements/Rebates"));

export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  "executive/cockpit": lazy(() => import("@/screens/executive/Cockpit")),
  "executive/money-trail": lazy(() => import("@/screens/executive/MoneyTrail")),
  "executive/performance": lazy(() => import("@/screens/executive/Performance")),
  "executive/promotions": lazy(() => import("@/screens/executive/Promotions")),
  "executive/agents": lazy(() => import("@/screens/executive/Agents")),
  "claims/desk": lazy(() => import("@/screens/claims/Desk")),
  "claims/inbox": lazy(() => import("@/screens/claims/Inbox")),
  "claims/finance-review": FinanceReview,
  "finance/posting": PostingApproval,
  "finance/erp": lazy(() => import("@/screens/finance/ErpMonitor")),
  "approver/proof-disputes": lazy(() => import("@/screens/approver/ProofDisputes")),
  "principal/proof": PrincipalProof,
  "claims/disputes": lazy(() => import("@/screens/claims/DisputesBoard")),
  "retail/desk": lazy(() => import("@/screens/retail/RetailDesk")),
  "retail/disputes": lazy(() => import("@/screens/retail/RetailDisputes")),
  "retail/terms": RetailTerms,
  "retail/readiness": RetailReadiness,
  "retail/claims": lazy(() => import("@/screens/retail/Claims")),
  "claims/claim-packs": ClaimPacks,
  "principal/overview": lazy(() => import("@/screens/principal/Overview")),
  "principal/approvals": PrincipalApprovals,
  "principal/envelope-requests": lazy(() => import("@/screens/principal/EnvelopeRequests")),
  "principal/promotions": lazy(() => import("@/screens/principal/Promotions")),
  "principal/statements": lazy(() => import("@/screens/principal/Statements")),
  "principal/claim-packs": ClaimPacks,
  "trade/workspace": lazy(() => import("@/screens/trade/Workspace")),
  "trade/calendar": lazy(() => import("@/screens/trade/Calendar")),
  "trade/promotions": lazy(() => import("@/screens/trade/Promotions")),
  "trade/reviews": Reviews,
  "trade/new": Builder,
  "trade/accounts": lazy(() => import("@/screens/trade/Accounts")),
  "trade/mechanics": lazy(() => import("@/screens/trade/Mechanics")),
  "finance/funds": lazy(() => import("@/screens/finance/FundsControl")),
  "finance/approvals": Approvals,
  "finance/envelopes": lazy(() => import("@/screens/finance/Envelopes")),
  "finance/budgets": lazy(() => import("@/screens/finance/Budgets")),
  "approver/decisions": Decisions,
  "approver/history": lazy(() => import("@/screens/approver/History")),
  "approver/portfolio": lazy(() => import("@/screens/approver/Portfolio")),
  "trade/execution": lazy(() => import("@/screens/trade/Execution")),
  "field/today": lazy(() => import("@/screens/field/Today")),
  "field/capture": FieldCapture,
  "field/stores": lazy(() => import("@/screens/field/Stores")),
  "field/issues": lazy(() => import("@/screens/field/Issues")),
  "field/me": lazy(() => import("@/screens/field/Me")),
  "admin/agents": lazy(() => import("@/screens/admin/AgentConsole")),
  "admin/ai": lazy(() => import("@/screens/admin/AiSettings")),
  "admin/integrations": lazy(() => import("@/screens/admin/Integrations")),
  "admin/configuration": lazy(() => import("@/screens/admin/Configuration")),
  "admin/masters": lazy(() => import("@/screens/admin/Masters")),
  "admin/authority": lazy(() => import("@/screens/admin/Authority")),
  "admin/policies": lazy(() => import("@/screens/admin/Policies")),
  "admin/data": lazy(() => import("@/screens/admin/Data")),
  "claims/settlements": Settlements,
  "retail/credit-notes": Settlements,
  // Rebase Phase 5: agreements and rebates
  "finance/agreements": Agreements,
  "finance/rebates": Rebates,
  "claims/rebates": Rebates,
  "principal/rebates": lazy(() => import("@/screens/agreements/RebateStatement"))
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
  "claims/finance-review": FinanceReview,
  "finance/posting": PostingApproval,
  "principal/proof": PrincipalProof,
  "trade/execution": lazy(() => import("@/screens/trade/ProofRecord")),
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
  "finance/envelopes": lazy(() => import("@/screens/finance/EnvelopeRecord")),
  "approver/portfolio": Promotion360,
  "finance/approvals": Approvals,
  "approver/decisions": Decisions,
  "principal/approvals": PrincipalApprovals,
  "field/capture": FieldCapture,
  "claims/settlements": CreditNoteRecord,
  "retail/credit-notes": CreditNoteRecord,
  "admin/integrations": CreditNoteRecord,
  "finance/agreements": Agreements,
  "finance/rebates": Rebates,
  "claims/rebates": Rebates
};
