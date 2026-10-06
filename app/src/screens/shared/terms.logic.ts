// Trade terms in the retail partner's format, English and Arabic (AI-CATALOGUE F5, Act 8). Code fills every slot of a
// fixed bilingual template from the locked, approved plan: amounts, dates, stores and SKUs. The model's Arabic
// translation (Phase 7) is a separate, flagged card, so no text here comes from a model.
import type { ActivityStageCode, Id, Mechanic, Promotion, PromotionLine, TradeTerms, World } from "@/domain/types";

/** Where terms are generated and sent: Approved only, where Kissflow takes the Terms section (regress-01, D115). */
const TERMS_STAGES: readonly ActivityStageCode[] = ["ACT.APPROVED"];

/**
 * Sent terms the customer can accept now: the activity waits at Customer acceptance (where Kissflow takes the Acceptance
 * section; regress-01, D115). A legacy promotion off the spine keeps the old rule (sent is enough).
 */
export function acceptableNow(p: Pick<Promotion, "tradeActivity">, t: Pick<TradeTerms, "status">): boolean {
  return t.status === "sent" && (p.tradeActivity === undefined || p.tradeActivity.stageCode === "ACT.ACCEPT");
}
import { formatDate, formatDateAr, formatDateTime } from "@/lib/format";
import { READINESS_WINDOW_DAYS } from "@/services/contracts";
import { personName } from "./people";

export const TERMS_KEYS = ["promotions", "promotionLines", "tradeTerms", "mechanics", "skus", "stores", "retailPartners", "principals", "brands", "people"] as const;
export type TermsSlice = Pick<World, (typeof TERMS_KEYS)[number]>;

const DISTRIBUTOR = "Crescent Bay Distribution";
const DISTRIBUTOR_SHORT = "Crescent Bay";

/** Keeps a Latin slot (a name, an amount, a reference) whole inside Arabic text: Unicode first-strong isolate. */
export const ltr = (s: string): string => `⁨${s}⁩`;

const MECHANIC_AR: Record<string, string> = {
  "mech-price-off": "خصم على السعر",
  "mech-foc": "بضاعة مجانية",
  "mech-qps": "خصم على حجم المشتريات",
  "mech-display": "دعم العرض",
  "mech-listing": "رسوم الإدراج",
  "mech-flyer": "النشرة الترويجية",
  "mech-sampling": "جلسات التذوق",
  "mech-loyalty": "برنامج الولاء المشترك"
};
const UNIT_AR: Record<string, string> = {
  cases: "كرتون",
  "free cases": "كرتون مجاني",
  "store-weeks": "أسبوع عرض",
  "SKU-stores": "صنف لكل فرع",
  insertions: "إدراج",
  sessions: "جلسة",
  "AED of member spend": "درهم من إنفاق الأعضاء"
};
const PROOF_EN = { sell_out: "sell-out data", photo: "store photos", erp_invoice: "the ERP invoice", document: "a supporting document" } as const;
const PROOF_AR = { sell_out: "بيانات المبيعات", photo: "صور الفروع", erp_invoice: "فاتورة نظام ERP", document: "مستند داعم" } as const;

/** Arabic count agreement for the few nouns the template counts: 1, 2, 3–10, 11 and more. */
function arCount(n: number, forms: { one: string; two: string; few: string; many: string }): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  if (n >= 3 && n <= 10) return `${n} ${forms.few}`;
  return `${n} ${forms.many}`;
}
const AR_DAYS = { one: "يوم واحد", two: "يومين", few: "أيام", many: "يوماً" };
const AR_WEEKS = { one: "أسبوع واحد", two: "أسبوعين", few: "أسابيع", many: "أسبوعاً" };

/** Each side of a bilingual clause. */
export interface Side {
  title: string;
  text?: string;
  items?: string[];
}
export interface TermsClause {
  key: "parties" | "promotion" | "stores" | "support" | "proof" | "readiness" | "slots" | "acceptance";
  en: Side;
  ar: Side;
}
export interface TermsLine {
  key: string;
  mechanicEn: string;
  mechanicAr: string;
  itemEn: string;
  itemAr: string;
  qty: number;
  unitEn: string;
  unitAr: string;
  /** AED per unit. */
  rate: number;
  spend: number;
}

export type TermsStatus = TradeTerms["status"] | "not_generated";

export interface TermsDocument {
  promotion: Promotion;
  terms: TradeTerms | null;
  status: TermsStatus;
  /** The terms id, or where it will be once generated. */
  reference: string;
  partnerName: string;
  formCode: string | null;
  titleEn: string;
  titleAr: string;
  lines: TermsLine[];
  total: number;
  /** The slots the plan proposes, prefilled for the partner to commit or change. */
  proposedSlots: string;
  clauses: TermsClause[];
}

/** Each retail partner's own form (Act 8: "in Palmgate's format"); partners without one get the plain title. */
const PARTNER_FORMAT: Record<string, { form: string; en: string; ar: string }> = {
  "rp-palmgate": { form: "PG-SPT", en: "Supplier promotion terms", ar: "شروط العرض الترويجي للمورّد" }
};

function supportLines(w: TermsSlice, p: Promotion, lines: PromotionLine[]): TermsLine[] {
  const groups = new Map<string, PromotionLine[]>();
  for (const l of lines) {
    const key = `${l.mechanicId}|${l.skuId ?? (l.storeId !== null ? "stores" : `wide:${l.id}`)}`;
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  return [...groups.entries()].map(([key, ls]) => {
    const first = ls[0];
    const mech = w.mechanics.find((m) => m.id === first.mechanicId) as Mechanic | undefined;
    const qty = ls.reduce((a, l) => a + l.plannedQty, 0);
    const spend = ls.reduce((a, l) => a + l.plannedSpend, 0);
    const unit = mech?.claimRule.qtyUnit ?? "units";
    let itemEn: string;
    let itemAr: string;
    if (first.skuId !== null) {
      itemEn = w.skus.find((s) => s.id === first.skuId)?.name ?? first.skuId;
      itemAr = ltr(itemEn);
    } else if (first.storeId !== null) {
      const n = new Set(ls.map((l) => l.storeId)).size;
      const all = n === p.storeIds.length;
      itemEn = all ? `All ${n} stores` : `${n} ${n === 1 ? "store" : "stores"}`;
      itemAr = all ? `جميع الفروع (${n})` : `الفروع (${n})`;
    } else {
      itemEn = first.note ?? "Partner-wide";
      itemAr = first.note !== null ? ltr(first.note) : "جميع الفروع";
    }
    return { key, mechanicEn: mech?.name ?? first.mechanicId, mechanicAr: MECHANIC_AR[first.mechanicId] ?? ltr(mech?.name ?? first.mechanicId), itemEn, itemAr, qty, unitEn: unit, unitAr: UNIT_AR[unit] ?? ltr(unit), rate: qty === 0 ? first.unitRate : spend / qty, spend };
  });
}

/** The gondola-end slots the plan implies: display support in every store, for its store-weeks, from the window start. */
export function proposedSlots(p: Promotion, lines: PromotionLine[]): { en: string; ar: string } {
  const display = lines.filter((l) => l.mechanicId === "mech-display" && l.storeId !== null);
  if (display.length === 0) return { en: "Shelf space for the promoted SKUs during the promotion window", ar: "مساحة على الرفوف للأصناف المشمولة طوال فترة العرض" };
  const n = new Set(display.map((l) => l.storeId)).size;
  const weeks = new Set(display.map((l) => l.plannedQty));
  const start = formatDate(p.start);
  if (weeks.size === 1) {
    const k = display[0].plannedQty;
    return {
      en: `A gondola end in each of the ${n} stores for ${k} ${k === 1 ? "week" : "weeks"} from ${start}`,
      ar: `رأس جندولا في كل فرع من الفروع الـ${n} لمدة ${arCount(k, AR_WEEKS)} اعتباراً من ${formatDateAr(p.start)}`
    };
  }
  return { en: `A gondola end in each of the ${n} stores during the promotion window`, ar: `رأس جندولا في كل فرع من الفروع الـ${n} طوال فترة العرض` };
}

export function termsDocument(w: TermsSlice, promotionId: Id): TermsDocument | null {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) return null;
  const terms = w.tradeTerms.find((t) => t.promotionId === p.id) ?? null;
  const partnerName = w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId;
  const principalName = w.principals.find((r) => r.id === p.principalId)?.name ?? p.principalId;
  const brandName = w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId;
  const banner = partnerName.split(" ")[0];
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const support = supportLines(w, p, lines);
  const total = support.reduce((a, l) => a + l.spend, 0);
  const slots = proposedSlots(p, lines);
  const stores = p.storeIds.map((id) => w.stores.find((s) => s.id === id)?.name ?? id);
  const format = PARTNER_FORMAT[p.partnerId];
  const mechanics = [...new Set(lines.map((l) => l.mechanicId))].map((id) => w.mechanics.find((m) => m.id === id)).filter((m): m is Mechanic => m !== undefined);
  const proofEn = mechanics.map((m) => `${m.name.toLowerCase().replace(/ \(.*\)$/, "")}: ${PROOF_EN[m.claimRule.evidence]}`).join("; ");
  const proofAr = mechanics.map((m) => `${MECHANIC_AR[m.id] ?? ltr(m.name)}: ${PROOF_AR[m.claimRule.evidence]}`).join("؛ ");
  const status: TermsStatus = terms?.status ?? "not_generated";
  const acceptor = terms?.acceptedById != null ? w.people.find((x) => x.id === terms.acceptedById) : undefined;

  const acceptance: TermsClause = (() => {
    const title = { en: "Acceptance", ar: "القبول" };
    if (terms?.status === "accepted" && terms.acceptedAt !== null) {
      const who = acceptor !== undefined ? `${acceptor.name}, ${acceptor.title}` : personName(w.people, terms.acceptedById);
      const order = terms.erpOrderRef ?? "";
      return {
        key: "acceptance",
        en: { title: title.en, text: `Accepted by ${who}, ${partnerName}, on ${formatDate(terms.acceptedAt)}. Order ${order} recorded to the simulated ERP.` },
        ar: { title: title.ar, text: `قبلها ${ltr(acceptor?.name ?? who)} (${ltr(acceptor?.title ?? "")}، ${ltr(partnerName)}) بتاريخ ${formatDateAr(terms.acceptedAt)}. سُجِّل أمر البيع ${ltr(order)} في نظام ERP التجريبي.` }
      };
    }
    if (terms?.status === "sent" && terms.sentAt !== null) {
      return { key: "acceptance", en: { title: title.en, text: `Sent on ${formatDate(terms.sentAt)}; awaiting acceptance by ${partnerName}.` }, ar: { title: title.ar, text: `أُرسلت بتاريخ ${formatDateAr(terms.sentAt)}، بانتظار قبول ${ltr(partnerName)}.` } };
    }
    if (terms?.status === "draft") {
      return { key: "acceptance", en: { title: title.en, text: `Draft: not sent to ${partnerName} yet.` }, ar: { title: title.ar, text: `مسودة: لم تُرسل إلى ${ltr(partnerName)} بعد.` } };
    }
    return { key: "acceptance", en: { title: title.en, text: "Preview from the approved plan: generate the terms to create the record." }, ar: { title: title.ar, text: "معاينة من الخطة المعتمدة: أنشئ الشروط لإنشاء السجل." } };
  })();

  const committed = terms?.status === "accepted" ? terms.slotsCommitted : null;
  const clauses: TermsClause[] = [
    {
      key: "parties",
      en: { title: "Parties", text: `Supplier: ${DISTRIBUTOR}, for ${principalName}. Retailer: ${partnerName}.` },
      ar: { title: "الأطراف", text: `المورّد: ${ltr(DISTRIBUTOR)} نيابةً عن ${ltr(principalName)}. بائع التجزئة: ${ltr(partnerName)}.` }
    },
    {
      key: "promotion",
      en: { title: "Promotion", text: `${p.name} (${brandName}) runs from ${formatDate(p.start)} to ${formatDate(p.end)} in the stores in clause 3.` },
      ar: { title: "العرض", text: `يُقام العرض ${ltr(`${p.name} (${brandName})`)} من ${formatDateAr(p.start)} إلى ${formatDateAr(p.end)} في الفروع المذكورة في البند 3.` }
    },
    { key: "stores", en: { title: `Stores (${stores.length})`, items: stores }, ar: { title: `الفروع (${stores.length})`, items: stores.map(ltr) } },
    { key: "support", en: { title: `Support from ${DISTRIBUTOR_SHORT}` }, ar: { title: `الدعم المقدَّم من ${ltr(DISTRIBUTOR_SHORT)}` } },
    {
      key: "proof",
      en: { title: "Claims and proof", text: `${banner} claims support after the promotion window, and each claim is paid against its proof. ${proofEn.replace(/^./, (c) => c.toUpperCase())}.` },
      ar: { title: "المطالبات والإثبات", text: `تُقدِّم ${ltr(banner)} مطالبات الدعم بعد انتهاء فترة العرض، وتُدفع كل مطالبة مقابل إثباتها. ${proofAr}.` }
    },
    {
      key: "readiness",
      en: { title: "Stock readiness", text: `${banner} confirms each store's quantity within ${READINESS_WINDOW_DAYS} ${READINESS_WINDOW_DAYS === 1 ? "day" : "days"} of accepting these terms, by 18:00 Dubai time; the confirmation window then locks.` },
      ar: { title: "جاهزية المخزون", text: `تؤكّد ${ltr(banner)} كمية كل فرع خلال ${arCount(READINESS_WINDOW_DAYS, AR_DAYS)} من قبول هذه الشروط، قبل الساعة 18:00 بتوقيت دبي، ثم تُغلق فترة التأكيد.` }
    },
    {
      key: "slots",
      en: { title: "Gondola-end slots", text: committed !== null ? `Committed by ${banner}: ${committed}` : `Proposed: ${slots.en}. ${banner} commits the slots when accepting.` },
      ar: { title: "مساحات رأس الجندولا", text: committed !== null ? `التزمت بها ${ltr(banner)}: ${ltr(committed)}` : `المقترح: ${slots.ar}. تلتزم ${ltr(banner)} بالمساحات عند القبول.` }
    },
    acceptance
  ];

  return {
    promotion: p,
    terms,
    status,
    reference: terms?.id ?? `TT-${p.id.slice(4)}`,
    partnerName,
    formCode: format?.form ?? null,
    titleEn: format?.en ?? `${partnerName} promotion terms`,
    titleAr: format?.ar ?? "شروط العرض الترويجي",
    lines: support,
    total,
    proposedSlots: slots.en,
    clauses
  };
}

export const TERMS_STATUS_LABEL: Record<TermsStatus, string> = { not_generated: "Not generated", draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined" };

export type TermsStep =
  | { kind: "not_ready"; note: string }
  | { kind: "generate"; note: string }
  | { kind: "send"; note: string }
  | { kind: "awaiting"; note: string }
  | { kind: "accepted"; note: string };

/** What Trade Marketing can do with a promotion's terms now: only what the services accept. */
export function termsStep(w: TermsSlice, promotionId: Id): TermsStep | null {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) return null;
  const terms = w.tradeTerms.find((t) => t.promotionId === p.id) ?? null;
  const partner = w.retailPartners.find((r) => r.id === p.partnerId);
  const partnerName = partner?.name ?? p.partnerId;
  const contact = partner !== undefined ? personName(w.people, partner.contactId) : partnerName;
  if (terms === null) {
    if (p.tradeActivity !== undefined && TERMS_STAGES.includes(p.tradeActivity.stageCode)) return { kind: "generate", note: `${p.name} is approved. Generate its terms in ${partnerName}'s format, English and Arabic, filled from the locked plan.` };
    return { kind: "not_ready", note: "Terms are generated and sent at Approved, before the agreement is issued." };
  }
  if (terms.status === "draft" && p.tradeActivity !== undefined && !TERMS_STAGES.includes(p.tradeActivity.stageCode))
    return { kind: "not_ready", note: "These terms are still a draft, and the activity has moved on from Approved, where Kissflow takes them: they can no longer be sent." };
  if (terms.status === "draft") return { kind: "send", note: `Generated ${formatDateTime(terms.generatedAt)}. Check the document, then send it to ${contact} at ${partnerName}.` };
  if (terms.status === "sent" && p.tradeActivity !== undefined && p.tradeActivity.customerEngagement !== "portal")
    return { kind: "awaiting", note: `Sent ${terms.sentAt !== null ? formatDateTime(terms.sentAt) : ""}: ${partnerName} is notified (notify-only customer); no acceptance is recorded, and the activity moves on its own steps.` };
  if (terms.status === "sent") return { kind: "awaiting", note: `Sent ${terms.sentAt !== null ? formatDateTime(terms.sentAt) : ""}: waiting on ${contact} at ${partnerName} to accept and commit the slots.` };
  if (terms.status === "accepted") return { kind: "accepted", note: `Accepted by ${personName(w.people, terms.acceptedById)}${terms.acceptedAt !== null ? ` on ${formatDate(terms.acceptedAt)}` : ""}; order ${terms.erpOrderRef ?? ""} recorded to the simulated ERP.` };
  return { kind: "not_ready", note: "These terms were declined." };
}

// ── The retail partner's Terms page ──────────────────────────────────────────────
export interface PartnerTermsItem {
  terms: TradeTerms;
  /** The customer can accept it now (the activity waits at Customer acceptance). */
  acceptable: boolean;
  promotionName: string;
  status: TermsStatus;
  when: string;
}

export interface PartnerTermsView {
  items: PartnerTermsItem[];
  toAccept: number;
  accepted: number;
  selectedId: Id | null;
  selected: TermsDocument | null;
}

/** The partner sees terms once they are sent (never a draft): those to accept first, newest first, then accepted ones. */
export function partnerTermsView(w: TermsSlice, partnerId: Id, selectedId?: Id): PartnerTermsView {
  const name = (id: Id) => w.promotions.find((p) => p.id === id)?.name ?? id;
  const visible = w.tradeTerms.filter((t) => t.partnerId === partnerId && t.status !== "draft");
  const rank = (t: TradeTerms) => (t.status === "sent" ? 0 : 1);
  const at = (t: TradeTerms) => (t.status === "sent" ? (t.sentAt ?? t.generatedAt) : (t.acceptedAt ?? t.sentAt ?? t.generatedAt));
  const items = [...visible]
    .sort((a, b) => rank(a) - rank(b) || at(b).localeCompare(at(a)) || b.id.localeCompare(a.id))
    .map((t) => ({ terms: t, acceptable: acceptableNow(w.promotions.find((p) => p.id === t.promotionId) ?? { tradeActivity: undefined }, t), promotionName: name(t.promotionId), status: t.status, when: t.status === "sent" ? `Sent ${formatDate(at(t))}` : t.status === "accepted" ? `Accepted ${formatDate(at(t))}` : TERMS_STATUS_LABEL[t.status] }));
  const chosen = selectedId === undefined ? items[0] : items.find((i) => i.terms.id === selectedId);
  return {
    items,
    toAccept: items.filter((i) => i.acceptable).length,
    accepted: items.filter((i) => i.status === "accepted").length,
    selectedId: chosen?.terms.id ?? null,
    selected: chosen === undefined ? null : termsDocument(w, chosen.terms.promotionId)
  };
}
