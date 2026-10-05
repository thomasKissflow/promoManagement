// The Disputes board (a Kissflow Board in Phase 6): five columns, SLA clocks computed now, value per column, and each
// card's route from PG Dispute Route (rebase T3.4, D59): who owns it and the SLA it runs on (the Claims Analyst resolves).
import { DISPUTE_STATUSES, type Dispute, type DisputeStatus, type World } from "@/domain/types";
import { DISPUTE_STATUS_LABEL } from "../shared/labels";
import { slaClock, type SlaClock } from "../shared/sla";
import { OPEN_DISPUTE } from "./desk.logic";

export const BOARD_KEYS = ["disputes", "retailPartners", "principals"] as const;
export type BoardSlice = Pick<World, (typeof BOARD_KEYS)[number]>;

export interface BoardCard {
  dispute: Dispute;
  party: string;
  /** What the dispute is about: a claim line or a claim pack. */
  subject: string;
  /** Open disputes only. */
  clock: SlaClock | null;
  /** The route's owner and SLA (D59), e.g. "Finance · The Commercial Finance queue · 10-day SLA"; null for an unrouted card. */
  route: string | null;
}

const ROUTE_TO = { finance: "Finance", initiator: "Initiator", level_3: "Level 3" } as const;

/** The route on a card, said plainly: where it goes, who owns it, its SLA. */
export function routeText(d: Dispute): string | null {
  const r = d.route;
  if (r === undefined) return null;
  return `${ROUTE_TO[r.routeTo]}${r.requiresExtraApproval ? " + extra approval" : ""} · ${r.ownerNote.replace(/\.$/, "")} · ${r.slaDays}-day SLA`;
}

export interface BoardColumn {
  status: DisputeStatus;
  label: string;
  total: number;
  cards: BoardCard[];
}

/** Open columns list the soonest reply first; closed columns the latest resolution first. */
export function disputeBoard(w: BoardSlice, asOf: string): BoardColumn[] {
  const party = (d: Dispute) => (d.partnerId !== null ? (w.retailPartners.find((p) => p.id === d.partnerId)?.name ?? d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner"));
  return DISPUTE_STATUSES.map((status) => {
    const open = OPEN_DISPUTE.has(status);
    const cards = w.disputes
      .filter((d) => d.status === status)
      .sort((a, b) => (open ? a.slaDueAt.localeCompare(b.slaDueAt) : (b.resolvedAt ?? "").localeCompare(a.resolvedAt ?? "")) || a.id.localeCompare(b.id))
      .map((d) => ({ dispute: d, party: party(d), subject: d.claimLineId ?? d.claimPackId ?? "", clock: open ? slaClock(d.slaDueAt, asOf) : null, route: routeText(d) }));
    return { status, label: DISPUTE_STATUS_LABEL[status], total: cards.reduce((a, c) => a + c.dispute.amount, 0), cards };
  });
}

/** The open columns a card can move to by hand; closing a dispute is Resolve, on its record. */
export function moveTargets(d: Dispute): DisputeStatus[] {
  return OPEN_DISPUTE.has(d.status) ? (["raised", "with_retailer", "responded"] as DisputeStatus[]).filter((s) => s !== d.status) : [];
}
