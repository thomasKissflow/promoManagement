// Commercial Finance's Envelopes directory (EXPERIENCE §4.4 depth) and the envelope record it opens: every support
// envelope with its position from the 2C envelope engine (as FundsControl does), its promotions and the requests
// that created or top it up.
import { envelopePosition, type EnvelopePosition } from "@/domain/engines";
import type { EnvelopeRequest, EnvelopeRequestStatus, EnvelopeTone, Id, SupportEnvelope, World } from "@/domain/types";
import { formatPct } from "@/lib/format";
import { promotionStatusLabel } from "../shared/labels";
import { periodText } from "./funds.logic";

export const ENVELOPES_KEYS = ["supportEnvelopes", "promotions", "claims", "claimLines", "settlements", "principals", "retailPartners", "policies", "envelopeRequests"] as const;
export type EnvelopesSlice = Pick<World, (typeof ENVELOPES_KEYS)[number]>;

export interface EnvelopeRow {
  id: Id;
  name: string;
  shortName: string;
  principalName: string;
  periodText: string;
  status: SupportEnvelope["status"];
  cap: number;
  committed: number;
  spent: number;
  available: number;
  utilisationPct: string;
  tone: EnvelopeTone;
  position: EnvelopePosition;
}

export interface EnvelopesView {
  rows: EnvelopeRow[];
  stats: { count: number; cap: number; committed: number; spent: number; available: number };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
export const envelopeShortName = (name: string): string => name.replace(/ Support$/, "");

function envelopeRow(w: EnvelopesSlice, e: SupportEnvelope): EnvelopeRow {
  const position = envelopePosition(e, w);
  return {
    id: e.id,
    name: e.name,
    shortName: envelopeShortName(e.name),
    principalName: w.principals.find((p) => p.id === e.principalId)?.name ?? e.principalId,
    periodText: periodText(e),
    status: e.status,
    cap: position.cap,
    committed: position.committed,
    spent: position.settled,
    available: position.available,
    utilisationPct: formatPct(position.utilisation),
    tone: position.tone,
    position
  };
}

export function envelopesView(w: EnvelopesSlice): EnvelopesView {
  const rows = [...w.supportEnvelopes].sort((a, b) => a.principalId.localeCompare(b.principalId) || a.periodStart.localeCompare(b.periodStart)).map((e) => envelopeRow(w, e));
  return {
    rows,
    stats: { count: rows.length, cap: sum(rows.map((r) => r.cap)), committed: sum(rows.map((r) => r.committed)), spent: sum(rows.map((r) => r.spent)), available: sum(rows.map((r) => r.available)) }
  };
}

export interface EnvelopePromotionRow {
  id: Id;
  name: string;
  partnerName: string;
  status: string;
  spend: number;
  committing: boolean;
}

export interface EnvelopeRequestRow {
  id: Id;
  kind: EnvelopeRequest["kind"];
  name: string;
  amount: number;
  status: EnvelopeRequestStatus;
  submittedAt: string | null;
  decidedAt: string | null;
  note: string | null;
}

export interface EnvelopeRecordView {
  envelope: SupportEnvelope;
  row: EnvelopeRow;
  promotions: EnvelopePromotionRow[];
  requests: EnvelopeRequestRow[];
}

export function envelopeRecordView(w: EnvelopesSlice, id: Id): EnvelopeRecordView | null {
  const e = w.supportEnvelopes.find((x) => x.id === id);
  if (e === undefined) return null;
  const row = envelopeRow(w, e);
  const partnerName = (pid: Id) => w.retailPartners.find((r) => r.id === pid)?.name ?? pid;
  const onIt = w.promotions.filter((p) => p.envelopeId === e.id && p.status !== "rejected" && p.status !== "withdrawn");
  const promotions: EnvelopePromotionRow[] = onIt
    .map((p) => ({ id: p.id, name: p.name, partnerName: partnerName(p.partnerId), status: promotionStatusLabel(p), spend: p.plannedSpend, committing: row.position.committingPromotionIds.includes(p.id) }))
    .sort((a, b) => Number(b.committing) - Number(a.committing) || b.spend - a.spend || a.id.localeCompare(b.id));
  const requests: EnvelopeRequestRow[] = w.envelopeRequests
    .filter((r) => r.envelopeId === e.id)
    .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""))
    .map((r) => ({ id: r.id, kind: r.kind, name: r.name, amount: r.amount, status: r.status, submittedAt: r.submittedAt, decidedAt: r.decidedAt, note: r.note }));
  return { envelope: e, row, promotions, requests };
}
