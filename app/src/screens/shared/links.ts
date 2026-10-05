// Where a record opens for each role: /:role/:slug/:id (plan 2B Task 2). A role with no route for a kind gets null,
// and the screen shows the reference as plain text instead of a link that goes nowhere.
import { recordPath } from "@/app/roles";
import type { RoleKey } from "@/domain/types";

export type LinkedKind = "claim" | "promotion" | "dispute" | "claimPack" | "review" | "draft" | "decision" | "creditNote" | "envelope";

/** The nav page each record opens under, per role. Every pair is registered in RECORD_PAGES by the 2D screen tasks. */
export const RECORD_ROUTES: Record<LinkedKind, Partial<Record<RoleKey, string>>> = {
  claim: { claims: "inbox", executive: "money-trail" },
  /** Commercial Finance and the Approver have no Promotions page: Promotion 360 opens under Funds control and Portfolio (2E). */
  promotion: { claims: "desk", executive: "promotions", principal: "promotions", trade: "promotions", finance: "funds", approver: "portfolio" },
  dispute: { claims: "disputes", retail: "disputes" },
  claimPack: { claims: "claim-packs", principal: "claim-packs" },
  /** A post-event review, keyed by the reviewed promotion's id (2E: Trade Marketing's Reviews page). */
  review: { trade: "reviews" },
  /** A plan in progress, keyed by the promotion's id (2E: Trade Marketing's builder under New promotion). */
  draft: { trade: "new" },
  /** An activity at an approval step, keyed by its id (Act 7): funds review, the levels, and the principal's approval. */
  decision: { finance: "approvals", approver: "decisions", principal: "approvals" },
  /** The e-invoice style credit note, keyed by its id (Phase 9 lite): the analyst's Settlements, the partner's Credit notes, the ERP queue. */
  creditNote: { claims: "settlements", retail: "credit-notes", admin: "integrations" },
  /** A support envelope's record, keyed by its id: Commercial Finance's Envelopes directory (2E). */
  envelope: { finance: "envelopes" }
};

export function recordHref(role: RoleKey, kind: LinkedKind, id: string): string | null {
  const slug = RECORD_ROUTES[kind][role];
  return slug === undefined ? null : recordPath(role, slug, id);
}
