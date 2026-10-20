// The posting split as screens show it (rebase design v2 §3.5, §4 posting sets, D54, D67; checklist T3.4-02, T3.4-03,
// T3.4-04): the next round's preview at finance review, a parked or posted set's four documents with the credit note's
// per-line tax, the zero documents said out loud, and the simulated ERP labels. Every figure is the posting engine's
// (Phase 1 postingSplit through postingRound.ts); every ERP number is simulated and says so.
import { fundPosition, openRoundLines, previewRound, roundLinesOf, type PostingPreview, type RoundLine } from "@/domain/engines";
import {
  CONFIG_LABELS, POSTING_LABELS, type ClaimLine, type Id, type ParkStatus, type PostingDocument, type PostingLine, type PostingSetFields, type Settlement, type TradeActivity, type World
} from "@/domain/types";
import { formatAed } from "@/lib/format";

/** Every ERP step and number carries this (design §6: the ERP is simulated). */
export const SIMULATED_ERP = "Simulated ERP";

/** What a posting preview or set needs from the world. */
export const POSTING_DOC_KEYS = [
  "promotions", "promotionLines", "claims", "claimLines", "settlements", "supportEnvelopes", "principalMargins", "taxClasses", "postingRules", "glAccounts", "policySettings",
  "principals", "legalEntities", "retailPartners"
] as const;
export type PostingDocSlice = Pick<World, (typeof POSTING_DOC_KEYS)[number]>;

export const DOCUMENT_ORDER: readonly PostingDocument[] = ["customer_credit_note", "principal_debit_note", "principal_fund_draw", "distributor_share", "margin_adjustment"];

export interface DocumentView {
  kind: PostingDocument;
  label: string;
  /** Who it is with, in words. */
  counterparty: string;
  net: number;
  tax: number;
  amount: number;
  account: string | null;
  docType: string | null;
  taxCode: string | null;
  /** The credit note's lines at their own rates (other documents: empty). */
  lines: Array<{ lineId: Id; net: number; tax: number; ratePct: number }>;
  /** The simulated ERP number, once parked. */
  erpDocNo: string | null;
}

export interface RoundPreviewView {
  status: "ready" | "blocked";
  issues: string[];
  gross: number;
  base: number;
  tax: number;
  lineCount: number;
  documents: DocumentView[];
  /** "Distributor share and margin adjustment are zero: not posted." or null. */
  omitted: string | null;
  fundCheck: string;
  method: string;
  origin: string;
  marginPct: number;
  explanation: string[];
}

const COUNTERPARTY: Record<PostingDocument, string> = {
  customer_credit_note: "Customer", principal_debit_note: "Principal", principal_fund_draw: "Principal's fund account", distributor_share: "Distributor (GL)", margin_adjustment: "Distributor (GL)"
};

/** The zero documents the split left out, in one sentence (null when all four post). */
export function omittedDocuments(present: readonly PostingDocument[]): string | null {
  const recovery = present.includes("principal_debit_note") || present.includes("principal_fund_draw");
  const missing = [
    ...(recovery ? [] : ["principal recovery"]),
    ...(present.includes("distributor_share") ? [] : ["distributor share"]),
    ...(present.includes("margin_adjustment") ? [] : ["margin adjustment"])
  ];
  if (missing.length === 0) return null;
  const words = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} ${missing.length === 1 ? "is" : "are"} zero: not posted.`;
}

function docsFromPreview(p: PostingPreview, numbers: ReadonlyMap<PostingDocument, string | null> = new Map()): DocumentView[] {
  return p.documents.map((d) => ({
    kind: d.kind, label: POSTING_LABELS.document[d.kind], counterparty: COUNTERPARTY[d.kind], net: d.net, tax: d.tax, amount: d.amount, account: d.account, docType: d.documentType, taxCode: d.taxCode,
    lines: d.kind === "customer_credit_note" ? d.lines : [], erpDocNo: numbers.get(d.kind) ?? null
  }));
}

function previewView(p: PostingPreview, lineCount: number, numbers?: ReadonlyMap<PostingDocument, string | null>): RoundPreviewView {
  const documents = docsFromPreview(p, numbers);
  return {
    status: p.status, issues: p.issues, gross: p.totals.gross, base: p.totals.base, tax: p.totals.tax, lineCount, documents, omitted: omittedDocuments(documents.map((d) => d.kind)),
    fundCheck: CONFIG_LABELS.fundCheck[p.fundCheck], method: p.method === null ? "No recovery" : CONFIG_LABELS.recoveryMethod[p.method], origin: CONFIG_LABELS.principalOrigin[p.origin], marginPct: p.marginPct,
    explanation: p.explanation
  };
}

/** The round Send to posting would park now: the accepted, not yet settled money on the activity (null when nothing is open). */
export function nextRoundPreview(w: PostingDocSlice, activity: TradeActivity): RoundPreviewView | null {
  const open = openRoundLines(w, activity);
  if (!(open.gross > 0)) return null;
  const lines = w.promotionLines.filter((l) => l.promotionId === activity.id);
  return previewView(previewRound(activity, open.lines, lines, w, fundPosition(activity, w)), open.lines.length);
}

/** The round lines of a stored set: deduction lines point at their activity lines; an execution round settles activity lines. */
export function setRoundLines(set: Pick<Settlement, "allocations">, claimLines: readonly Pick<ClaimLine, "id" | "promotionLineIds">[]): RoundLine[] {
  return roundLinesOf(set, claimLines).map((l) => (l.activityLineIds.length === 0 ? { ...l, activityLineIds: [l.lineId] } : l));
}

/**
 * A stored set's documents: the amounts and simulated numbers are the set's own (PG Posting Line); the credit note's per-line
 * tax is the engine's split of the same round, shown for reading. Pre-rebase sets were split at their own time and keep it.
 */
export function setDocuments(w: PostingDocSlice, set: Settlement & { postingSet: PostingSetFields }): DocumentView[] {
  const activity = w.promotions.find((p) => p.id === set.postingSet.activityId);
  let lineTax = new Map<PostingDocument, DocumentView["lines"]>();
  if (activity?.tradeActivity !== undefined) {
    try {
      const preview = previewRound(activity as TradeActivity, setRoundLines(set, w.claimLines), w.promotionLines.filter((l) => l.promotionId === activity.id), w, null);
      lineTax = new Map(preview.documents.map((d) => [d.kind, d.kind === "customer_credit_note" ? d.lines : []]));
    } catch {
      lineTax = new Map();
    }
  }
  return [...set.postingSet.lines]
    .sort((a, b) => DOCUMENT_ORDER.indexOf(a.document) - DOCUMENT_ORDER.indexOf(b.document))
    .map((l: PostingLine) => ({
      kind: l.document, label: POSTING_LABELS.document[l.document], counterparty: COUNTERPARTY[l.document], net: l.amountBase, tax: l.taxAmount, amount: l.amountGross, account: l.account, docType: l.docType,
      taxCode: l.taxCode, lines: lineTax.get(l.document) ?? [], erpDocNo: l.erpDocNo
    }));
}

export const PARK_TONE: Record<ParkStatus, "neutral" | "proof" | "attention" | "critical" | "primary"> = { not_parked: "neutral", parked: "attention", posted: "proof", reversed: "neutral", failed: "critical" };

/** "Parked (Simulated ERP)", "Posted (Simulated ERP)", "Reversed before posting". */
export function parkLabel(s: ParkStatus): string {
  if (s === "reversed") return "Reversed before posting";
  if (s === "parked" || s === "posted") return `${POSTING_LABELS.parkStatus[s]} (${SIMULATED_ERP})`;
  return POSTING_LABELS.parkStatus[s];
}

/** The posting sets of an activity, oldest round first. */
export function postingSetsOf(w: Pick<World, "settlements">, activityId: Id): Array<Settlement & { postingSet: PostingSetFields }> {
  return w.settlements
    .filter((s): s is Settlement & { postingSet: PostingSetFields } => s.postingSet !== undefined && s.postingSet.activityId === activityId)
    .sort((a, b) => a.postingSet.round - b.postingSet.round || a.postingSet.attempt - b.postingSet.attempt);
}

/** "Round 2 · attempt 2" (attempt shown only after a reversal). */
export const roundLabel = (ps: Pick<PostingSetFields, "round" | "attempt">): string => (ps.attempt > 1 ? `Round ${ps.round} · attempt ${ps.attempt}` : `Round ${ps.round}`);

/** One sentence for a set's documents: "Customer credit note AED 65,100 · Principal debit note AED 65,100". */
export const documentsSentence = (docs: readonly Pick<DocumentView, "label" | "amount">[]): string => docs.map((d) => `${d.label} ${formatAed(d.amount, { fils: true })}`).join(" · ");

/** The documents of stored posting lines in document order (a rebate settlement's set, D129). */
export function linesDocuments(lines: readonly PostingLine[]): DocumentView[] {
  return [...lines]
    .sort((a, b) => DOCUMENT_ORDER.indexOf(a.document) - DOCUMENT_ORDER.indexOf(b.document))
    .map((l) => ({
      kind: l.document, label: POSTING_LABELS.document[l.document], counterparty: COUNTERPARTY[l.document], net: l.amountBase, tax: l.taxAmount, amount: l.amountGross, account: l.account, docType: l.docType,
      taxCode: l.taxCode, lines: [], erpDocNo: l.erpDocNo
    }));
}

/** A split preview as screens show it (a rebate settlement before finance review parks it). */
export const previewDocuments = (p: PostingPreview): RoundPreviewView => previewView(p, p.lines.length);
