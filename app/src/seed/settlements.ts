// Disputes, settlements with their credit notes, and the upstream claim packs with payment.
import type { Actor, ClaimPack, CreditNote, Dispute, PaymentConfirmation, Settlement } from "@/domain/types";
import { addDays } from "@/lib/time";
import { at } from "./constants";
import { claimLines, claims } from "./claims";

const mariam: Actor = { kind: "human", personId: "ps-mariam" };
const settler: Actor = { kind: "agent", agent: "straight_through_settler" };

type SettlementRow = [id: string, claimId: string, lines: Array<[lineNo: number, amount: number]>, by: Actor, on: string, time: string, posted: boolean];
const SETTLEMENT_ROWS: SettlementRow[] = [
  ["STL-2026-0301", "DF-CLM-0588", [[1, 58_400], [2, 58_200], [3, 60_000]], settler, "2026-08-11", "02:10", true],
  ["STL-2026-0302", "DN-PG-2187", [[1, 58_500], [2, 61_200], [4, 8_000]], settler, "2026-08-07", "02:20", true],
  ["STL-2026-0305", "DN-PG-2187", [[3, 104_000]], mariam, "2026-08-20", "11:00", true],
  ["STL-2026-0306", "DN-PG-2244", [[1, 22_800]], settler, "2026-08-12", "02:15", true],
  ["STL-2026-0309", "DF-CLM-0590", [[1, 49_000], [2, 30_000], [3, 25_000]], mariam, "2026-09-05", "10:00", true],
  ["STL-2026-0311", "DN-PG-2263", [[2, 37_350], [3, 41_400]], settler, "2026-08-29", "02:05", true],
  ["STL-2026-0312", "DN-PG-2263", [[1, 30_800]], mariam, "2026-09-09", "15:00", true],
  ["STL-2026-0314", "SQ-DN-3290", [[1, 90_000]], mariam, "2026-09-22", "12:00", true],
  // Overnight, Straight-Through Settler: 9 lines, AED 486,000. ERP postings still queued.
  ["STL-2026-0318", "DN-PG-2291", [[1, 99_400], [2, 78_000], [3, 100_000]], settler, "2026-09-24", "02:05", false],
  ["STL-2026-0319", "DF-CLM-0612", [[1, 48_300]], settler, "2026-09-24", "02:07", false],
  ["STL-2026-0320", "DF-CLM-0613", [[1, 30_600]], settler, "2026-09-24", "02:08", false],
  ["STL-2026-0321", "SQ-DN-3307", [[1, 28_000], [2, 26_400]], settler, "2026-09-24", "02:10", false],
  ["STL-2026-0322", "DF-CLM-0614", [[1, 34_500]], settler, "2026-09-24", "02:12", false],
  ["STL-2026-0323", "DF-CLM-0615", [[1, 40_800]], settler, "2026-09-24", "02:13", false]
];

const cnId = (settlementId: string) => `CN-2026-0${Number(settlementId.slice(-3)) + 100}`;
const partnerOf = (claimId: string) => claims.find((c) => c.id === claimId)?.partnerId ?? "";

export const settlements: Settlement[] = SETTLEMENT_ROWS.map(([id, claimId, lines, by, on, time, posted]) => {
  const allocations = lines.map(([n, amount]) => ({ lineId: `${claimId}-L${n}`, amount }));
  return {
    id,
    claimId,
    allocations,
    amount: allocations.reduce((a, x) => a + x.amount, 0),
    approvedBy: by,
    approvedAt: at(on, time),
    status: posted ? "posted" : "approved",
    erpPosting: posted ? "posted" : "queued",
    creditNoteId: cnId(id)
  };
});

export const creditNotes: CreditNote[] = settlements.map((s) => ({
  id: s.creditNoteId,
  settlementId: s.id,
  partnerId: partnerOf(s.claimId as string),
  amount: s.amount,
  issuedAt: addDays(s.approvedAt, 1 / 24),
  language: "en+ar",
  format: "e_invoice_style",
  status: "issued"
}));

function lineDispute(id: string, claimLineId: string, amount: number, reason: Dispute["reason"], status: Dispute["status"], raised: string, extra: Partial<Dispute> = {}): Dispute {
  const line = claimLines.find((l) => l.id === claimLineId);
  if (line === undefined) throw new Error(`unknown claim line ${claimLineId}`);
  const raisedAt = at(raised.split("T")[0], raised.split("T")[1]);
  return {
    id,
    claimId: line.claimId,
    claimLineId,
    claimPackId: null,
    partnerId: partnerOf(line.claimId),
    principalId: null,
    amount,
    storeIds: [],
    reason,
    status,
    raisedBy: mariam,
    raisedAt,
    slaDueAt: addDays(raisedAt, 10),
    letterId: null,
    thread: [{ at: raisedAt, actor: mariam, body: "Dispute raised with the supporting evidence attached.", evidenceId: null }],
    outcome: null,
    resolvedAt: null,
    ...extra
  };
}

export const disputes: Dispute[] = [
  lineDispute("DSP-2026-024", "DN-PG-2187-L3", 8_000, "missing_evidence", "resolved", "2026-08-07T10:00", {
    storeIds: ["st-pg-al-majaz"],
    outcome: { recovered: 8_000, accepted: 0, writtenOff: 0 },
    resolvedAt: at("2026-08-14", "13:00"),
    thread: [
      { at: at("2026-08-07", "10:00"), actor: mariam, body: "No display evidence for Palmgate Al Majaz and the planned visit was missed.", evidenceId: null },
      { at: at("2026-08-13", "09:20"), actor: { kind: "human", personId: "ps-faisal" }, body: "Accepted. The display was not built at Al Majaz.", evidenceId: null }
    ]
  }),
  lineDispute("DSP-2026-027", "DN-PG-2263-L1", 2_200, "over_claim", "with_retailer", "2026-09-10T10:30", {
    thread: [{ at: at("2026-09-10", "10:30"), actor: mariam, body: "30 sessions claimed; 28 were planned and evidenced.", evidenceId: null }]
  }),
  lineDispute("DSP-2026-028", "DF-CLM-0590-L2", 3_400, "price_mismatch", "written_off", "2026-08-26T09:00", {
    outcome: { recovered: 0, accepted: 0, writtenOff: 3_400 },
    resolvedAt: at("2026-09-05", "09:45"),
    thread: [
      { at: at("2026-08-26", "09:00"), actor: mariam, body: "Loyalty co-op claimed on AED 267,200 of member spend; the plan covers AED 240,000.", evidenceId: null },
      { at: at("2026-09-02", "16:10"), actor: { kind: "human", personId: "ps-ahmed" }, body: "Our loyalty report shows the higher spend. We cannot reissue it.", evidenceId: null },
      { at: at("2026-09-05", "09:45"), actor: { kind: "human", personId: "ps-arjun" }, body: "Write-off approved: below the recovery threshold.", evidenceId: null }
    ]
  }),
  {
    id: "DSP-2026-029",
    claimId: null,
    claimLineId: null,
    claimPackId: "CP-2026-013",
    partnerId: null,
    principalId: "pr-verdalia",
    amount: 25_000,
    storeIds: [],
    reason: "missing_evidence",
    status: "responded",
    raisedBy: { kind: "human", personId: "ps-lina" },
    raisedAt: at("2026-09-16", "11:00"),
    slaDueAt: at("2026-09-26", "11:00"),
    letterId: null,
    thread: [
      { at: at("2026-09-16", "11:00"), actor: { kind: "human", personId: "ps-lina" }, body: "Display photos are missing from the pack for two stores.", evidenceId: null },
      { at: at("2026-09-18", "14:30"), actor: mariam, body: "Photos for all five stores attached from the visit log.", evidenceId: null }
    ],
    outcome: null,
    resolvedAt: null
  },
  lineDispute("DSP-2026-030", "SQ-DN-3290-L1", 6_000, "over_claim", "raised", "2026-09-22T11:30", {
    thread: [{ at: at("2026-09-22", "11:30"), actor: mariam, body: "2,400 free cases claimed; 2,250 were planned.", evidenceId: null }]
  })
];

const settledFor = (promotionId: string) =>
  settlements.filter((s) => claims.find((c) => c.id === s.claimId)?.promotionId === promotionId).reduce((a, s) => a + s.amount, 0);

export const claimPacks: ClaimPack[] = [
  { id: "CP-2026-011", principalId: "pr-halden", promotionIds: ["PRM-2026-0131"], cadence: "per_promotion", periodStart: at("2026-07-01"), periodEnd: at("2026-07-31"), amount: settledFor("PRM-2026-0131"), status: "paid", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-08-12", "03:00"), submittedAt: at("2026-08-18", "10:00"), confirmedAt: at("2026-08-25", "15:00"), confirmedById: "ps-daniel", statementNo: "SOA-2026-011", narrativeId: null },
  { id: "CP-2026-012", principalId: "pr-orchardline", promotionIds: ["PRM-2026-0133"], cadence: "monthly", periodStart: at("2026-07-01"), periodEnd: at("2026-07-31"), amount: settledFor("PRM-2026-0133"), status: "confirmed", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-08-21", "03:00"), submittedAt: at("2026-08-24", "10:00"), confirmedAt: at("2026-09-03", "12:00"), confirmedById: "ps-claire", statementNo: "SOA-2026-012", narrativeId: null },
  { id: "CP-2026-013", principalId: "pr-verdalia", promotionIds: ["PRM-2026-0135"], cadence: "per_promotion", periodStart: at("2026-07-01"), periodEnd: at("2026-08-15"), amount: settledFor("PRM-2026-0135"), status: "disputed", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-09-06", "03:00"), submittedAt: at("2026-09-08", "10:00"), confirmedAt: null, confirmedById: null, statementNo: null, narrativeId: null },
  { id: "CP-2026-014", principalId: "pr-halden", promotionIds: ["PRM-2026-0142"], cadence: "per_promotion", periodStart: at("2026-07-01"), periodEnd: at("2026-08-31"), amount: null, status: "draft", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: at("2026-09-24", "03:10"), submittedAt: null, confirmedAt: null, confirmedById: null, statementNo: null, narrativeId: "AI-CPN-CP-2026-014" }
];

export const paymentConfirmations: PaymentConfirmation[] = [
  { id: "PAY-2026-011", claimPackId: "CP-2026-011", amount: settledFor("PRM-2026-0131"), reference: "HB-PAY-88410", paidAt: at("2026-09-10", "12:00"), proofDocumentName: "HB-PAY-88410.pdf", recordedById: "ps-mariam" }
];
