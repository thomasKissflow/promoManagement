// Downstream deductions and claims, their normalised lines and what each line was matched against.
import type { Claim, ClaimLine, MatchResult } from "@/domain/types";
import { shiftIso } from "@/lib/time";
import { at } from "./constants";
import { evidence } from "./execution";
import { retailPartners } from "./partners";
import { promotionLines, promotions } from "./promotions";
import { erpInvoices } from "./sellout";

type LineRow = {
  mech: string;
  sku?: string;
  stores?: string[];
  desc: string;
  ref: string;
  period: [string, string];
  qty: number;
  amount: number;
  accepted: number;
  disputed?: number;
  recovered?: number;
  writtenOff?: number;
  escalated?: boolean;
  duplicateOf?: string;
};
type ClaimRow = { id: string; promotionId: string; received: string; channel: Claim["channel"]; language: Claim["language"]; confidence: number; lines: LineRow[] };

const PG_ALL = ["al-barsha", "mirdif", "silicon-oasis", "motor-city", "al-qusais", "deira", "jvc", "marina", "al-nahda", "al-majaz", "khalifa-city", "al-reem", "al-ain", "rak"].map((s) => `st-pg-${s}`);
const df = (...slugs: string[]) => slugs.map((s) => `st-df-${s}`);
const JUL_AUG: [string, string] = ["2026-07-01", "2026-08-31"];

const CLAIM_ROWS: ClaimRow[] = [
  { id: "DF-CLM-0588", promotionId: "PRM-2026-0131", received: "2026-08-10T11:20", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-hs-500", desc: "Price-off Spring 500ml ×12", ref: "DF-0588-1", period: ["2026-07-01", "2026-07-31"], qty: 14_600, amount: 58_400, accepted: 58_400 },
    { mech: "price-off", sku: "sku-hs-15", desc: "Price-off Spring 1.5L ×6", ref: "DF-0588-2", period: ["2026-07-01", "2026-07-31"], qty: 19_400, amount: 58_200, accepted: 58_200 },
    { mech: "display", stores: df("jumeirah", "karama", "arabian-ranches", "al-warqa", "business-bay", "khalidiyah"), desc: "End-cap display, 6 stores", ref: "DF-0588-3", period: ["2026-07-01", "2026-07-31"], qty: 24, amount: 60_000, accepted: 60_000 }
  ] },
  { id: "DN-PG-2187", promotionId: "PRM-2026-0133", received: "2026-08-06T10:05", channel: "email_inbox", language: "en+ar", confidence: 0.95, lines: [
    { mech: "price-off", sku: "sku-oc-ss150", desc: "Price-off Crisps Sea Salt 150g", ref: "PG-PO-7702", period: ["2026-07-01", "2026-07-31"], qty: 19_500, amount: 58_500, accepted: 58_500 },
    { mech: "price-off", sku: "sku-oc-cl150", desc: "Price-off Crisps Chilli Lime 150g", ref: "PG-PO-7703", period: ["2026-07-01", "2026-07-31"], qty: 20_400, amount: 61_200, accepted: 61_200 },
    { mech: "display", stores: PG_ALL, desc: "Display support, 14 stores", ref: "PG-DS-7704", period: ["2026-07-01", "2026-07-31"], qty: 56, amount: 112_000, accepted: 104_000, recovered: 8_000, escalated: true },
    { mech: "flyer", desc: "Summer snack flyer", ref: "PG-FL-7705", period: ["2026-07-01", "2026-07-31"], qty: 1, amount: 8_000, accepted: 8_000 }
  ] },
  { id: "DN-PG-2244", promotionId: "PRM-2026-0142", received: "2026-08-11T09:40", channel: "email_inbox", language: "en+ar", confidence: 0.96, lines: [
    { mech: "price-off", sku: "sku-hc-lm15", desc: "Price-off Chill Lemon Mint 1.5L, 1–14 Jul", ref: "PG-PO-7731", period: ["2026-07-01", "2026-07-14"], qty: 3_800, amount: 22_800, accepted: 22_800 }
  ] },
  { id: "DF-CLM-0590", promotionId: "PRM-2026-0135", received: "2026-08-25T14:10", channel: "email_inbox", language: "en", confidence: 0.98, lines: [
    { mech: "price-off", sku: "sku-vp-oud", desc: "Price-off Pure Oud Body Wash", ref: "DF-0590-1", period: ["2026-07-01", "2026-08-15"], qty: 2_450, amount: 49_000, accepted: 49_000 },
    { mech: "loyalty", desc: "Loyalty co-op on member spend", ref: "DF-0590-2", period: ["2026-07-01", "2026-08-15"], qty: 267_200, amount: 33_400, accepted: 30_000, writtenOff: 3_400, escalated: true },
    { mech: "display", stores: df("jumeirah", "arabian-ranches", "business-bay", "khalidiyah", "al-khan"), desc: "Display, 5 stores", ref: "DF-0590-3", period: ["2026-07-01", "2026-08-15"], qty: 25, amount: 25_000, accepted: 25_000 }
  ] },
  { id: "DN-PG-2263", promotionId: "PRM-2026-0137", received: "2026-08-28T16:00", channel: "email_inbox", language: "en+ar", confidence: 0.93, lines: [
    { mech: "sampling", desc: "Sampling sessions", ref: "PG-SM-7790", period: ["2026-07-10", "2026-08-10"], qty: 30, amount: 33_000, accepted: 30_800, disputed: 2_200, escalated: true },
    { mech: "price-off", sku: "sku-ob-oh", desc: "Price-off Bars Oat & Honey", ref: "PG-PO-7791", period: ["2026-07-10", "2026-08-10"], qty: 4_150, amount: 37_350, accepted: 37_350 },
    { mech: "price-off", sku: "sku-ob-da", desc: "Price-off Bars Date & Almond", ref: "PG-PO-7792", period: ["2026-07-10", "2026-08-10"], qty: 4_600, amount: 41_400, accepted: 41_400 }
  ] },
  { id: "SQ-DN-3290", promotionId: "PRM-2026-0145", received: "2026-09-15T12:30", channel: "whatsapp_inbox", language: "en", confidence: 0.9, lines: [
    { mech: "foc", sku: "sku-hc-mg1", desc: "Free goods Chill Mango 1L", ref: "SQ-3290-1", period: ["2026-07-15", "2026-08-31"], qty: 2_400, amount: 96_000, accepted: 90_000, disputed: 6_000, escalated: true }
  ] },
  // Overnight: six deductions read by Claim Intake between 22:00 and 01:00.
  { id: "DN-PG-2291", promotionId: "PRM-2026-0142", received: "2026-09-23T22:14", channel: "email_inbox", language: "en+ar", confidence: 0.94, lines: [
    { mech: "price-off", sku: "sku-hc-or15", desc: "Price-off Chill Orange 1.5L", ref: "PG-PO-7810", period: JUL_AUG, qty: 14_200, amount: 99_400, accepted: 99_400 },
    { mech: "price-off", sku: "sku-hc-lm15", desc: "Price-off Chill Lemon Mint 1.5L, 15 Jul–31 Aug", ref: "PG-PO-7811", period: ["2026-07-15", "2026-08-31"], qty: 13_000, amount: 78_000, accepted: 78_000 },
    { mech: "price-off", sku: "sku-hc-ap15", desc: "Price-off Chill Apple 1.5L", ref: "PG-PO-7812", period: JUL_AUG, qty: 12_500, amount: 100_000, accepted: 100_000 },
    { mech: "display", stores: PG_ALL, desc: "Display support, gondola ends, 14 stores", ref: "PG-DS-7813", period: JUL_AUG, qty: 112, amount: 168_000, accepted: 0, escalated: true },
    { mech: "price-off", sku: "sku-hc-lm15", desc: "Price-off Chill Lemon Mint 1.5L, 1–14 Jul", ref: "PG-PO-7731", period: ["2026-07-01", "2026-07-14"], qty: 3_800, amount: 22_800, accepted: 0, escalated: true, duplicateOf: "DN-PG-2244-L1" }
  ] },
  { id: "DF-CLM-0612", promotionId: "PRM-2026-0147", received: "2026-09-23T23:02", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-hc-or15", desc: "Price-off Chill Orange 1.5L", ref: "DF-0612-1", period: ["2026-08-17", "2026-09-13"], qty: 6_900, amount: 48_300, accepted: 48_300 }
  ] },
  { id: "DF-CLM-0613", promotionId: "PRM-2026-0144", received: "2026-09-23T23:05", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-ob-oh", desc: "Price-off Bars Oat & Honey", ref: "DF-0613-1", period: ["2026-08-10", "2026-09-10"], qty: 3_400, amount: 30_600, accepted: 30_600 }
  ] },
  { id: "SQ-DN-3307", promotionId: "PRM-2026-0145", received: "2026-09-23T23:40", channel: "whatsapp_inbox", language: "en", confidence: 0.91, lines: [
    { mech: "qps", sku: "sku-hc-or15", desc: "Volume rebate Chill Orange 1.5L", ref: "SQ-3307-1", period: ["2026-07-15", "2026-08-31"], qty: 7_000, amount: 28_000, accepted: 28_000 },
    { mech: "qps", sku: "sku-hc-ap15", desc: "Volume rebate Chill Apple 1.5L", ref: "SQ-3307-2", period: ["2026-07-15", "2026-08-31"], qty: 6_600, amount: 26_400, accepted: 26_400 }
  ] },
  { id: "DF-CLM-0614", promotionId: "PRM-2026-0144", received: "2026-09-24T00:10", channel: "email_inbox", language: "en", confidence: 0.98, lines: [
    { mech: "display", stores: df("jumeirah", "karama", "business-bay", "al-khan", "khalidiyah"), desc: "Display, 5 stores", ref: "DF-0614-1", period: ["2026-08-10", "2026-09-10"], qty: 15, amount: 34_500, accepted: 34_500 }
  ] },
  { id: "DF-CLM-0615", promotionId: "PRM-2026-0147", received: "2026-09-24T00:12", channel: "email_inbox", language: "en", confidence: 0.99, lines: [
    { mech: "price-off", sku: "sku-hc-ap15", desc: "Price-off Chill Apple 1.5L", ref: "DF-0615-1", period: ["2026-08-17", "2026-09-13"], qty: 5_100, amount: 40_800, accepted: 40_800 }
  ] }
];

/** Claims whose lines the Straight-Through Settler settled (the rest were decided by an analyst). */
export const AGENT_SETTLED_CLAIMS = new Set(["DF-CLM-0588", "DN-PG-2187", "DN-PG-2244", "DN-PG-2263", "DN-PG-2291", "DF-CLM-0612", "DF-CLM-0613", "SQ-DN-3307", "DF-CLM-0614", "DF-CLM-0615"]);

function promo(id: string) {
  const p = promotions.find((x) => x.id === id);
  if (p === undefined) throw new Error(`unknown promotion ${id}`);
  return p;
}

function planLinesFor(promotionId: string, r: LineRow): string[] {
  const mechanicId = `mech-${r.mech}`;
  return promotionLines
    .filter((l) => l.promotionId === promotionId && l.mechanicId === mechanicId)
    .filter((l) => (r.sku !== undefined ? l.skuId === r.sku : r.stores !== undefined ? l.storeId !== null && r.stores.includes(l.storeId) : true))
    .map((l) => l.id);
}

export const claimLines: ClaimLine[] = CLAIM_ROWS.flatMap((c) =>
  c.lines.map((r, i) => ({
    id: `${c.id}-L${i + 1}`,
    claimId: c.id,
    lineNo: i + 1,
    promotionId: c.promotionId,
    promotionLineIds: planLinesFor(c.promotionId, r),
    mechanicId: `mech-${r.mech}`,
    skuId: r.sku ?? null,
    storeIds: r.stores ?? [],
    description: r.desc,
    retailerRef: r.ref,
    periodStart: at(r.period[0]),
    periodEnd: at(r.period[1]),
    claimedQty: r.qty,
    claimedAmount: r.amount,
    acceptedAmount: r.accepted,
    disputedAmount: r.disputed ?? 0,
    recoveredAmount: r.recovered ?? 0,
    writtenOffAmount: r.writtenOff ?? 0
  }))
);

const undecided = (l: ClaimLine) => l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;

export const claims: Claim[] = CLAIM_ROWS.map((c) => {
  const p = promo(c.promotionId);
  const partner = retailPartners.find((r) => r.id === p.partnerId);
  const lines = claimLines.filter((l) => l.claimId === c.id);
  const settledOut = lines.every((l) => undecided(l) === 0 && l.disputedAmount === 0);
  const [date, time] = c.received.split("T");
  return {
    id: c.id,
    partnerId: p.partnerId,
    principalId: p.principalId,
    promotionId: p.id,
    format: partner?.claimFormat ?? "pdf_deduction_note",
    language: c.language,
    channel: c.channel,
    sourceDocumentName: `${c.id}.${partner?.claimFormat === "excel_claim" ? "xlsx" : partner?.claimFormat === "scanned_image" ? "jpg" : "pdf"}`,
    receivedAt: at(date, time),
    documentTotal: lines.reduce((a, l) => a + l.claimedAmount, 0),
    intakeConfidence: c.confidence,
    intakeSource: "ai",
    status: settledOut ? "closed" : "open"
  };
});

function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endKey = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= endKey) return out;
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
}

const PHOTO_MECHANICS = new Set(["mech-display", "mech-sampling", "mech-listing"]);

export const matchResults: MatchResult[] = CLAIM_ROWS.flatMap((c) => {
  const p = promo(c.promotionId);
  return c.lines.map((r, i) => {
    const lineId = `${c.id}-L${i + 1}`;
    const line = claimLines.find((l) => l.id === lineId) as ClaimLine;
    const months = monthsBetween(line.periodStart, line.periodEnd);
    const erpInvoiceIds = line.skuId === null ? [] : erpInvoices.filter((inv) => inv.partnerId === p.partnerId && inv.principalId === p.principalId && months.includes(inv.invoiceDate.slice(0, 7))).map((inv) => inv.id);
    const evidenceIds = PHOTO_MECHANICS.has(line.mechanicId) ? evidence.filter((e) => e.promotionId === p.id && (line.storeIds.length === 0 || line.storeIds.includes(e.storeId))).map((e) => e.id) : [];
    const straight = r.escalated !== true && AGENT_SETTLED_CLAIMS.has(c.id);
    return {
      id: `MR-${lineId}`,
      claimLineId: lineId,
      matchedAt: shiftIso(at(c.received.split("T")[0], c.received.split("T")[1]), 40_000),
      promotionLineIds: line.promotionLineIds,
      erpInvoiceIds,
      evidenceIds,
      duplicateOfLineId: r.duplicateOf ?? null,
      agentDecision: r.escalated === true ? "escalated" : straight ? "straight_through" : null,
      agentRunId: r.escalated === true ? `AR-EXC-${lineId}` : straight ? `AR-SET-${c.id}` : null,
      explanationId: c.id === "DN-PG-2291" && r.escalated === true ? `AI-MX-${lineId}` : null
    };
  });
});
