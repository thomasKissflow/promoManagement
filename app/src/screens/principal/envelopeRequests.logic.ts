// The brand owner's envelope requests (Halden's scope, Act 4 extra): what Crescent Bay has asked for on this
// principal's behalf, its status and any decided note — read from EnvelopeRequest, scoped by principalId.
import type { Brand, EnvelopeRequest, EnvelopeRequestStatus, SupportEnvelope, World } from "@/domain/types";
import { formatDate } from "@/lib/format";

export const ENVELOPE_REQUESTS_KEYS = ["envelopeRequests", "principals", "brands", "supportEnvelopes", "people"] as const;
export type EnvelopeRequestsSlice = Pick<World, (typeof ENVELOPE_REQUESTS_KEYS)[number]>;

export const REQUEST_STATUS_LABEL: Record<EnvelopeRequestStatus, string> = {
  draft: "Draft",
  pending: "Awaiting a decision",
  approved: "Approved",
  rejected: "Rejected"
};

/** Draft and pending first (still open), most recent first; then approved and rejected, most recently decided first. */
const ORDER: Record<EnvelopeRequestStatus, number> = { pending: 0, draft: 1, approved: 2, rejected: 3 };

export interface EnvelopeRequestRow {
  request: EnvelopeRequest;
  kindLabel: string;
  periodLabel: string;
  statusLabel: string;
}

export interface EnvelopeRequestsView {
  principalId: string;
  principalName: string;
  brands: Brand[];
  /** The principal's own envelopes, approved and open now: what a top-up request can target. */
  openEnvelopes: SupportEnvelope[];
  rows: EnvelopeRequestRow[];
  pending: number;
  pendingAmount: number;
}

function toRow(r: EnvelopeRequest): EnvelopeRequestRow {
  return { request: r, kindLabel: r.kind === "new" ? "New envelope" : "Top-up", periodLabel: `${formatDate(r.periodStart)} – ${formatDate(r.periodEnd)}`, statusLabel: REQUEST_STATUS_LABEL[r.status] };
}

export function envelopeRequestsView(w: EnvelopeRequestsSlice, principalId: string): EnvelopeRequestsView {
  const rows = w.envelopeRequests
    .filter((r) => r.principalId === principalId)
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (b.submittedAt ?? b.decidedAt ?? "").localeCompare(a.submittedAt ?? a.decidedAt ?? "") || b.id.localeCompare(a.id))
    .map(toRow);
  const pendingRows = rows.filter((r) => r.request.status === "pending");
  return {
    principalId,
    principalName: w.principals.find((p) => p.id === principalId)?.name ?? principalId,
    brands: w.brands.filter((b) => b.principalId === principalId),
    openEnvelopes: w.supportEnvelopes.filter((e) => e.principalId === principalId && e.status === "approved"),
    rows,
    pending: pendingRows.length,
    pendingAmount: pendingRows.reduce((a, r) => a + r.request.amount, 0)
  };
}
