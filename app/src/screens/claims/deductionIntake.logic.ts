// Deduction intake from every channel (rebase T3.4, design v2 §2.7 Intake, D36, D65): the documents waiting in each
// channel this demo morning, and the intake input each becomes. All fictional sample documents: a statement deduction,
// the Retail Partner's own portal claim (Faisal's upload; Claim Intake reads it in the analyst's session, D36), an email
// and a WhatsApp message (both inboxes simulated), and a paper claim typed by hand (no AI label: F7). Reading one creates
// the deduction at Intake; matching is the next step, on its record. Pure.
import { DEDUCTION_LABELS, type Claim, type DeductionChannel, type Id, type World } from "@/domain/types";
import type { DeductionIntakeInput } from "@/services/contracts";

export const INTAKE_KEYS = ["claims", "retailPartners", "people", "promotions"] as const;
export type IntakeSlice = Pick<World, (typeof INTAKE_KEYS)[number]>;

type SampleLine = DeductionIntakeInput["lines"][number];

export interface IntakeSample {
  channel: DeductionChannel;
  documentNumber: string;
  partnerId: Id;
  principalId: Id;
  format: Claim["format"];
  language: Claim["language"];
  documentName: string;
  /** Who sent it in: the Retail Partner for a portal claim, else the channel itself. */
  uploadedById: Id | null;
  /** When it arrived in its channel, said on screen (it is read now). */
  arrived: string;
  description: string;
  intakeConfidence: number | null;
  lines: SampleLine[];
  /** What the presenter can expect matching to find (said before reading, so nothing is a surprise). */
  expect: string;
}

const at = (date: string, time = "00:00") => `${date}T${time}:00+04:00`;

/** One document per channel. The portal claim is the one D65 describes (PC-PG-3001, AED 51,800 against Back to School Hair Care). */
export const INTAKE_SAMPLES: readonly IntakeSample[] = [
  {
    channel: "statement", documentNumber: "SQ-ST-3320", partnerId: "rp-souqline", principalId: "pr-orchardline", format: "scanned_image", language: "en", documentName: "SQ-ST-3320.pdf", uploadedById: null,
    arrived: "Statement of account, received 07:55", description: "Statement deduction: volume rebate on salted crisps", intakeConfidence: 0.96,
    lines: [{ promotionLineIds: [], mechanicId: "mech-qps", skuId: "sku-oc-ss150", storeIds: [], description: "Volume rebate Salted crisps 150g, 1–20 Sep", retailerRef: "SQ-3320-1", periodStart: at("2026-09-01"), periodEnd: at("2026-09-20"), claimedQty: 9_000, claimedAmount: 18_000 }],
    expect: "One line against Crisps Bulk Rebate."
  },
  {
    channel: "portal_claim", documentNumber: "PC-PG-3001", partnerId: "rp-palmgate", principalId: "pr-verdalia", format: "pdf_deduction_note", language: "en+ar", documentName: "PC-PG-3001.pdf", uploadedById: "ps-faisal",
    arrived: "Uploaded on the Palmgate portal at 08:40", description: "Portal claim from the retail partner", intakeConfidence: 0.97,
    lines: [{ promotionLineIds: [], mechanicId: "mech-price-off", skuId: "sku-vb-ash", storeIds: [], description: "Price-off Botanics Argan Shampoo, 24 Aug–20 Sep", retailerRef: "PG-PO-7864", periodStart: at("2026-08-24"), periodEnd: at("2026-09-20"), claimedQty: 1_850, claimedAmount: 51_800, brandId: "br-verdalia-botanics" }],
    expect: "One price-off line against Back to School Hair Care."
  },
  {
    channel: "email", documentNumber: "DF-CLM-0640", partnerId: "rp-dunefresh", principalId: "pr-halden", format: "excel_claim", language: "en", documentName: "DF-CLM-0640.xlsx", uploadedById: null,
    arrived: "Email attachment, received 08:05", description: "Claim sheet: Chill Orange price-off", intakeConfidence: 0.93,
    lines: [{ promotionLineIds: [], mechanicId: "mech-price-off", skuId: "sku-hc-or15", storeIds: [], description: "Price-off Chill Orange 1.5L", retailerRef: "DF-0612-1", periodStart: at("2026-08-17"), periodEnd: at("2026-09-13"), claimedQty: 4_025, claimedAmount: 48_300 }],
    expect: "The same line as DF-CLM-0612 last night."
  },
  {
    channel: "whatsapp", documentNumber: "SQ-DN-3330", partnerId: "rp-souqline", principalId: "pr-verdalia", format: "scanned_image", language: "en", documentName: "SQ-DN-3330.jpg", uploadedById: null,
    arrived: "Photo of a debit note, received 08:20", description: "Debit note: free goods on olive soap", intakeConfidence: 0.88,
    lines: [{ promotionLineIds: [], mechanicId: "mech-foc", skuId: "sku-vp-olv", storeIds: [], description: "Free goods Olive soap, June", retailerRef: "SQ-3330-1", periodStart: at("2026-06-01"), periodEnd: at("2026-06-30"), claimedQty: 800, claimedAmount: 9_600 }],
    expect: "A June period, before any activity of this account ran."
  },
  {
    channel: "manual", documentNumber: "PG-MAN-0007", partnerId: "rp-palmgate", principalId: "pr-verdalia", format: "pdf_deduction_note", language: "en", documentName: "PG-MAN-0007 (paper claim)", uploadedById: null,
    arrived: "Paper claim handed in at the 08:30 account meeting", description: "Paper claim typed by hand", intakeConfidence: null,
    lines: [{ promotionLineIds: [], mechanicId: "mech-price-off", skuId: "sku-vb-aco", storeIds: [], description: "Price-off Botanics Argan Conditioner, 24 Aug–20 Sep", retailerRef: "PG-PO-7871", periodStart: at("2026-08-24"), periodEnd: at("2026-09-20"), claimedQty: 1_200, claimedAmount: 33_600 }],
    expect: "One price-off line against Back to School Hair Care."
  }
];

export interface IntakeOption {
  sample: IntakeSample;
  channelLabel: string;
  simulated: boolean;
  partnerName: string;
  uploadedBy: string | null;
  total: number;
  /** Read already (the deduction exists): its id links to the record. */
  readAlready: boolean;
  /** How it will be read, said before reading (F7). */
  reader: string;
}

export function intakeOptions(w: IntakeSlice): IntakeOption[] {
  return INTAKE_SAMPLES.map((s) => ({
    sample: s,
    channelLabel: DEDUCTION_LABELS.channel[s.channel],
    simulated: s.channel === "email" || s.channel === "whatsapp",
    partnerName: w.retailPartners.find((r) => r.id === s.partnerId)?.name ?? s.partnerId,
    uploadedBy: s.uploadedById === null ? null : (w.people.find((p) => p.id === s.uploadedById)?.name ?? s.uploadedById),
    total: s.lines.reduce((a, l) => a + l.claimedAmount, 0),
    readAlready: w.claims.some((c) => c.id === s.documentNumber),
    reader: s.channel === "manual" ? "You type it in: no AI reads it" : s.channel === "portal_claim" ? "Claim Intake (AI + rules) reads it in your session" : "Claim Intake (AI + rules) reads it"
  }));
}

/** The intake input a sample becomes. A portal claim is uploaded by the Retail Partner; the rest arrive through their channel. */
export function intakeInputOf(s: IntakeSample, analystId: Id): DeductionIntakeInput {
  const total = s.lines.reduce((a, l) => a + l.claimedAmount, 0);
  return {
    documentNumber: s.documentNumber, channel: s.channel, partnerId: s.partnerId, principalId: s.principalId, statementReference: s.documentNumber, statementAmount: total, description: s.description,
    channelNote: s.channel === "email" && s.format === "excel_claim" ? "Excel attachment" : null, format: s.format, language: s.language, documentName: s.documentName,
    uploadedBy: s.uploadedById !== null ? { kind: "human", personId: s.uploadedById } : s.channel === "manual" ? { kind: "human", personId: analystId } : { kind: "agent", agent: "claim_intake" },
    intakeConfidence: s.intakeConfidence, intakeSource: s.channel === "manual" ? "manual" : "ai", lines: s.lines.map((l) => ({ ...l }))
  };
}
