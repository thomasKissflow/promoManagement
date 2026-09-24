// Reviews, the Next-Cycle Planner's recommendation and the AI texts the storyline shows (stored, state "ready").
// AI texts never contain absolute dates, so they stay true after the world is shifted to today.
import type { AiOutput, NextCycleRecommendation, Scorecard } from "@/domain/types";
import { at } from "./constants";

export const scorecards: Scorecard[] = [
  { id: "SC-PRM-2026-0131", promotionId: "PRM-2026-0131", status: "final", createdAt: at("2026-08-20", "03:00"), finalisedAt: at("2026-09-02", "11:00"), finalisedById: "ps-omar", verdictId: null },
  { id: "SC-PRM-2026-0133", promotionId: "PRM-2026-0133", status: "final", createdAt: at("2026-08-22", "03:00"), finalisedAt: at("2026-08-22", "15:00"), finalisedById: "ps-rania", verdictId: null },
  { id: "SC-PRM-2026-0135", promotionId: "PRM-2026-0135", status: "final", createdAt: at("2026-09-06", "03:00"), finalisedAt: at("2026-09-06", "15:00"), finalisedById: "ps-omar", verdictId: null },
  { id: "SC-PRM-2026-0137", promotionId: "PRM-2026-0137", status: "draft", createdAt: at("2026-09-15", "03:00"), finalisedAt: null, finalisedById: null, verdictId: null },
  { id: "SC-PRM-2026-0142", promotionId: "PRM-2026-0142", status: "draft", createdAt: at("2026-09-24", "02:30"), finalisedAt: null, finalisedById: null, verdictId: "AI-RV-SC-PRM-2026-0142" }
];

export const nextCycleRecommendations: NextCycleRecommendation[] = [
  {
    id: "NCR-2026-0142",
    scorecardId: "SC-PRM-2026-0142",
    sourcePromotionId: "PRM-2026-0142",
    createdPromotionId: "PRM-2027-0007",
    createdAt: at("2026-09-24", "02:40"),
    agentRunId: "AR-NCP-PRM-2026-0142",
    proposedMix: [
      { mechanicId: "mech-display", plannedSpend: 252_000, reason: "Display support outperformed price-off at hypermarkets" },
      { mechanicId: "mech-price-off", plannedSpend: 198_000, reason: "A lighter price-off protects margin" },
      { mechanicId: "mech-foc", plannedSpend: 160_000, reason: "An iftar bundle targets the evening basket" }
    ],
    rationaleId: "AI-NCR-NCR-2026-0142"
  }
];

const MODEL = "gemini-3.8-flash";

export const aiOutputs: AiOutput[] = [
  {
    id: "AI-EXN-DN-PG-2291", kind: "claim_extraction_note", recordRef: { kind: "claim", id: "DN-PG-2291" }, tag: "AI", state: "ready", model: MODEL, basis: "deduction note PDF, English and Arabic", generatedAt: at("2026-09-23", "22:15"),
    text: "Read 5 lines from a bilingual deduction note. The header total of AED 468,200 matches the sum of the lines. The promotion was identified from the Palmgate reference and the claim period.", textAr: null
  },
  {
    id: "AI-MX-DN-PG-2291-L4", kind: "match_explanation", recordRef: { kind: "claimLine", id: "DN-PG-2291-L4" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "plan, visit log and shelf evidence", generatedAt: at("2026-09-24", "02:20"),
    text: "Display support is claimed for 14 stores at AED 12,000 each. Verified shelf photos exist for 11 stores. Silicon Oasis, Motor City and Al Qusais have no photo and their planned visits were missed, so the evidence gate holds AED 36,000.", textAr: null
  },
  {
    id: "AI-MX-DN-PG-2291-L5", kind: "match_explanation", recordRef: { kind: "claimLine", id: "DN-PG-2291-L5" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "earlier deductions from Palmgate", generatedAt: at("2026-09-24", "02:21"),
    text: "This line repeats Palmgate reference PG-PO-7731: the same SKU, the same 3,800 cases and the same AED 22,800 already deducted on DN-PG-2244 and settled. It is a duplicate.", textAr: null
  },
  {
    id: "AI-NCR-NCR-2026-0142", kind: "next_cycle_rationale", recordRef: { kind: "recommendation", id: "NCR-2026-0142" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "Summer Chill review and the Halden FY27 H1 envelope", generatedAt: at("2026-09-24", "02:40"),
    text: "Display support returned more incremental cases per dirham than price-off at Palmgate in Summer Chill, so this draft moves spend into display. The price-off drops to about 10% to protect margin, and an iftar bundle with free Mango 1L targets the evening basket. Two stores have no last-cycle history and no target yet.", textAr: null
  },
  {
    id: "AI-RLN-PRM-2027-0007", kind: "reallocation_note", recordRef: { kind: "promotion", id: "PRM-2027-0007" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "envelope position and committed lines", generatedAt: at("2026-09-24", "02:42"),
    text: "This plan takes the Halden FY27 H1 envelope to 97% of its cap. The New Year flyer at Dunefresh has the lowest expected return of the committed lines; moving AED 40,000 from it keeps the envelope below 96%.", textAr: null
  },
  {
    id: "AI-RV-SC-PRM-2026-0142", kind: "review_verdict", recordRef: { kind: "scorecard", id: "SC-PRM-2026-0142" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "sell-out baseline, claims and evidence", generatedAt: at("2026-09-24", "02:30"),
    text: "Provisional: the lift was real but uneven. Display stores beat price-off-only stores, the 1L range lost some volume to the promoted 1.5L range, and sales dipped for two weeks afterwards. Continue display at hypermarkets, reduce the price-off depth, start a bundle mechanic.", textAr: null
  },
  {
    id: "AI-CPN-CP-2026-014", kind: "claim_pack_narrative", recordRef: { kind: "claimPack", id: "CP-2026-014" }, tag: "AI + rules", state: "ready", model: MODEL, basis: "plan, settlements and shelf evidence", generatedAt: at("2026-09-24", "03:10"),
    text: "Summer Chill: AED 420,000 planned across price-off and display support in 14 Palmgate stores. Price-off is settled against sell-out. Display proof covers 11 stores; 3 stores are in dispute with the retailer.", textAr: null
  }
];
