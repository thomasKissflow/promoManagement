// Settlements as the simulated ERP sees them (Phase 9 lite): the posting queue, the rows on the Claims Analyst's
// Settlements page and the retail partner's Credit notes, and the e-invoice style credit note document.
// Figures come from the stored settlement and its allocations; nothing here is stored.
import { ROLES } from "@/app/roles";
import type { Claim, ClaimLine, Id, World } from "@/domain/types";
import { postingOf, type ErpPosting } from "@/integrations/erp";
import { personName } from "../shared/people";

export const SETTLEMENT_KEYS = ["settlements", "creditNotes", "claims", "claimLines", "retailPartners", "promotions", "mechanics", "people"] as const;
export type SettlementSlice = Pick<World, (typeof SETTLEMENT_KEYS)[number]>;

/** The distributor issues every credit note (the seller on the document). */
export const SELLER_NAME = ROLES.claims.org;

/** A tax registration number is not modelled: the document shows this placeholder, labelled demo. */
export const TRN_PLACEHOLDER = "000000000000000";

export interface SettlementRow {
  posting: ErpPosting;
  partnerId: Id;
  partnerName: string;
  claimId: Id | null;
  approvedByName: string;
  byAgent: boolean;
}

const partnerNameOf = (w: Pick<World, "retailPartners">, id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;

/** Every settlement (or one partner's), newest first. A reversed settlement stays listed: nothing is deleted. */
export function settlementRows(w: SettlementSlice, scope: { partnerId?: string } = {}): SettlementRow[] {
  return w.settlements
    .map((s) => {
      const claim = w.claims.find((c) => c.id === s.claimId);
      const partnerId = claim?.partnerId ?? w.creditNotes.find((c) => c.id === s.creditNoteId)?.partnerId ?? "";
      return {
        posting: postingOf(s, w.creditNotes),
        partnerId,
        partnerName: partnerNameOf(w, partnerId),
        claimId: s.claimId,
        approvedByName: s.approvedBy.kind === "agent" ? "Straight-Through Settler" : personName(w.people, s.approvedBy.personId),
        byAgent: s.approvedBy.kind === "agent"
      };
    })
    .filter((r) => scope.partnerId === undefined || r.partnerId === scope.partnerId)
    .sort((a, b) => b.posting.settlement.approvedAt.localeCompare(a.posting.settlement.approvedAt) || b.posting.settlement.id.localeCompare(a.posting.settlement.id));
}

/** A credit note is void when it was voided, or when its settlement never posts (reversed, incl. a posting set reversed before posting, D54). */
export const creditNoteVoid = (p: ErpPosting): boolean => p.creditNote?.status === "void" || p.state === "reversed";

export interface PostingSummary {
  queued: number;
  queuedAmount: number;
  queuedLines: number;
  posted: number;
  postedAmount: number;
  reversed: number;
}

export function postingSummary(rows: readonly SettlementRow[]): PostingSummary {
  const by = (state: ErpPosting["state"]) => rows.filter((r) => r.posting.state === state);
  const queued = by("queued");
  const posted = by("posted");
  return {
    queued: queued.length,
    queuedAmount: queued.reduce((a, r) => a + r.posting.settlement.amount, 0),
    queuedLines: queued.reduce((a, r) => a + r.posting.settlement.allocations.length, 0),
    posted: posted.length,
    postedAmount: posted.reduce((a, r) => a + r.posting.settlement.amount, 0),
    reversed: by("reversed").length
  };
}

// ── The credit note document ─────────────────────────────────────────────────

export interface CreditNoteLine {
  no: number;
  lineId: Id;
  description: string;
  detail: string;
  amount: number;
}

export interface CreditNoteDoc {
  id: Id;
  status: "issued" | "void";
  issuedAt: string;
  posting: ErpPosting;
  seller: { name: string; trn: string };
  buyer: { name: string; group: string | null; trn: string };
  claim: Pick<Claim, "id" | "sourceDocumentName" | "receivedAt"> | null;
  promotionNames: string[];
  lines: CreditNoteLine[];
  subtotal: number;
  /** VAT is not modelled in this demo (no tax field anywhere in the domain), so the total is the subtotal. */
  vat: null;
  total: number;
  /** The allocations add up to the credit note's stored amount (to the fils). */
  totalsAgree: boolean;
}

function lineDetail(w: SettlementSlice, l: ClaimLine | undefined): string {
  if (l === undefined) return "";
  const mechanic = w.mechanics.find((m) => m.id === l.mechanicId)?.name;
  const promotion = l.promotionId === null ? null : (w.promotions.find((p) => p.id === l.promotionId)?.name ?? l.promotionId);
  return [mechanic, promotion, `retailer ref ${l.retailerRef}`].filter((x): x is string => x !== undefined && x !== null).join(" · ");
}

/**
 * The credit note `id` as an e-invoice style document, or null when it does not exist or sits outside the viewer's
 * scope (a retail partner opens only its own).
 */
export function creditNoteDoc(w: SettlementSlice, id: Id, scope: { partnerId?: string } = {}): CreditNoteDoc | null {
  const cn = w.creditNotes.find((c) => c.id === id);
  if (cn === undefined) return null;
  if (scope.partnerId !== undefined && cn.partnerId !== scope.partnerId) return null;
  const s = w.settlements.find((x) => x.id === cn.settlementId);
  if (s === undefined) return null;
  const partner = w.retailPartners.find((r) => r.id === cn.partnerId);
  const claim = w.claims.find((c) => c.id === s.claimId) ?? null;
  const lines = s.allocations.map((a, i) => {
    const l = w.claimLines.find((x) => x.id === a.lineId);
    return { no: i + 1, lineId: a.lineId, description: l?.description ?? a.lineId, detail: lineDetail(w, l), amount: a.amount };
  });
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  const promotionIds = [...new Set(s.allocations.map((a) => w.claimLines.find((x) => x.id === a.lineId)?.promotionId).filter((x): x is string => typeof x === "string"))];
  return {
    id: cn.id,
    status: creditNoteVoid(postingOf(s, w.creditNotes)) ? "void" : cn.status,
    issuedAt: cn.issuedAt,
    posting: postingOf(s, w.creditNotes),
    seller: { name: SELLER_NAME, trn: TRN_PLACEHOLDER },
    buyer: { name: partner?.name ?? cn.partnerId, group: partner?.group ?? null, trn: TRN_PLACEHOLDER },
    claim: claim === null ? null : { id: claim.id, sourceDocumentName: claim.sourceDocumentName, receivedAt: claim.receivedAt },
    promotionNames: promotionIds.map((pid) => w.promotions.find((p) => p.id === pid)?.name ?? pid),
    lines,
    subtotal,
    vat: null,
    total: subtotal,
    totalsAgree: Math.round(subtotal * 100) === Math.round(cn.amount * 100)
  };
}

/** The bilingual headings of the document: English first, Arabic beside it (right to left). */
export const CN_HEADINGS = {
  title: { en: "Credit note", ar: "إشعار دائن" },
  seller: { en: "Seller", ar: "البائع" },
  buyer: { en: "Buyer", ar: "المشتري" },
  number: { en: "Credit note number", ar: "رقم الإشعار الدائن" },
  issued: { en: "Issue date", ar: "تاريخ الإصدار" },
  reference: { en: "Reference", ar: "المرجع" },
  erp: { en: "ERP posting", ar: "الترحيل إلى ERP" },
  trn: { en: "TRN", ar: "رقم التسجيل الضريبي" },
  lines: { en: "Lines", ar: "البنود" },
  description: { en: "Description", ar: "الوصف" },
  amount: { en: "Amount", ar: "المبلغ" },
  subtotal: { en: "Subtotal", ar: "المجموع الفرعي" },
  vat: { en: "VAT", ar: "ضريبة القيمة المضافة" },
  total: { en: "Total credit", ar: "إجمالي الإشعار" },
  qr: { en: "QR code", ar: "رمز الاستجابة السريعة" }
} as const;
