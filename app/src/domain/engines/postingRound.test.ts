// Posting rounds (T3.2-06, T3.2-10, D54, D67, D73): the Phase 1 split on a round's settled lines with the activity's
// co-funding, type, posting class, principal, entity, customer country and fund position, on the S3 seed.
import { describe, expect, it } from "vitest";
import type { PostingSetFields, TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import {
  fundPosition, nextPostingRound, parkDecision, plannedRecovery, postDecision, postedRoundFigures, postingIdempotencyKey, postingSetFrom, previewRound, reverseDecision, roundLinesOf, type RoundLine
} from "./postingRound";

function find<T extends { id: string }>(xs: T[], id: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`missing ${id}`);
  return x;
}
const activity = (w: World, id: string) => find(w.promotions, id) as TradeActivity;
const linesOf = (w: World, id: string) => w.promotionLines.filter((l) => l.promotionId === id);
const docs = (p: ReturnType<typeof previewRound>) => p.documents.map((d) => [d.kind, d.net, d.tax, d.amount]);

/** Summer Chill's Round 2 after Act 3: L1–L3 cleared (277,400) and the display settled at 144,000. */
function round2(w: World): RoundLine[] {
  const ids = (claimLineId: string) => find(w.claimLines, claimLineId).promotionLineIds;
  return [
    { lineId: "DN-PG-2291-L1", gross: 99_400, activityLineIds: ids("DN-PG-2291-L1") },
    { lineId: "DN-PG-2291-L2", gross: 78_000, activityLineIds: ids("DN-PG-2291-L2") },
    { lineId: "DN-PG-2291-L3", gross: 100_000, activityLineIds: ids("DN-PG-2291-L3") },
    { lineId: "DN-PG-2291-L4", gross: 144_000, activityLineIds: ids("DN-PG-2291-L4") }
  ];
}

describe("the fund check reads the fund position with the pipeline excluding this item (D73)", () => {
  const w = buildSeedWorld();
  it("Halden FY26 H2: available 580,000; pipeline 353,400 (0145 85,500 · 0147 119,700 · 0152 148,200), Summer Chill excluded", () => {
    const f = fundPosition(activity(w, "PRM-2026-0142"), w);
    expect(f).toEqual({ envelopeId: "env-hal-fy26h2", available: 580_000, pipeline: 353_400, pipelineItems: [{ activityId: "PRM-2026-0145", recovery: 85_500 }, { activityId: "PRM-2026-0147", recovery: 119_700 }, { activityId: "PRM-2026-0152", recovery: 148_200 }] });
    expect(plannedRecovery(activity(w, "PRM-2026-0142"), w.principalMargins)).toBe(226_800);
  });
  it("counts Summer Chill in 0147's pipeline (it is in execution), never 0147 itself", () => {
    const f = fundPosition(activity(w, "PRM-2026-0147"), w);
    expect([f?.pipeline, f?.pipelineItems.map((x) => x.activityId)]).toEqual([460_500, ["PRM-2026-0142", "PRM-2026-0145", "PRM-2026-0152"]]);
  });
});

describe("Act 3: Summer Chill Round 2, gross 421,400, the 4-document split (N11)", () => {
  const w = buildSeedWorld();
  const sc = activity(w, "PRM-2026-0142");
  const fund = fundPosition(sc, w);
  it("fund check YES (226,600 left ≥ 216,720): customer credit note, principal fund draw, distributor share, margin adjustment", () => {
    const p = previewRound(sc, round2(w), linesOf(w, sc.id), w, fund);
    expect([p.status, p.origin, p.fundCheck, p.method, p.marginPct, p.marginRuleId]).toEqual(["ready", "foreign", "yes", "fund_draw", 10, "pm-halden-off-shelf"]);
    expect(docs(p)).toEqual([
      ["customer_credit_note", 401_333.34, 20_066.66, 421_400],
      ["principal_fund_draw", 216_720, 0, 216_720],
      ["distributor_share", 160_533.34, 0, 160_533.34],
      ["margin_adjustment", 24_080, 0, 24_080]
    ]);
    expect(p.documents[1].account).toBe("FND-1001");
    expect(216_720 + 160_533.34 + 24_080).toBeCloseTo(401_333.34, 2);
  });
  it("fund check NO: the principal debit note of 216,720 + 10,836 = 227,556 instead of the fund draw; the other three unchanged", () => {
    const p = previewRound(sc, round2(w), linesOf(w, sc.id), w, fund === null ? null : { ...fund, pipeline: fund.pipeline + 10_000 });
    expect(p.fundCheck).toBe("no");
    expect(docs(p)).toEqual([
      ["customer_credit_note", 401_333.34, 20_066.66, 421_400],
      ["principal_debit_note", 216_720, 10_836, 227_556],
      ["distributor_share", 160_533.34, 0, 160_533.34],
      ["margin_adjustment", 24_080, 0, 24_080]
    ]);
  });
  it("NA with no fund position: the debit note, as for the pre-rebase rounds", () => {
    expect(previewRound(sc, round2(w), linesOf(w, sc.id), w, null).fundCheck).toBe("na");
  });
});

describe("the other reference splits (checklist §3.3)", () => {
  const w = buildSeedWorld();
  const rl = (ids: string[]) => ids.map((id) => ({ lineId: id, gross: find(w.claimLines, id).claimedAmount, activityLineIds: find(w.claimLines, id).promotionLineIds }));
  it("PRM-2026-0144 (Orchardline, Local, no fund account, 100% co-funding, no margin): 2 documents of 62,000 + 3,100", () => {
    const a = activity(w, "PRM-2026-0144");
    const p = previewRound(a, rl(["DF-CLM-0613-L1", "DF-CLM-0614-L1"]), linesOf(w, a.id), w, fundPosition(a, w));
    expect([p.fundCheck, docs(p)]).toEqual(["na", [["customer_credit_note", 62_000, 3_100, 65_100], ["principal_debit_note", 62_000, 3_100, 65_100]]]);
  });
  it("PRM-2026-0147 (Halden, Discount, margin 5%): credit note 89,100; fund draw 48,368.57 (YES) or debit note 48,368.57 + 2,418.43 (NO)", () => {
    const a = activity(w, "PRM-2026-0147");
    const f = fundPosition(a, w);
    const yes = previewRound(a, rl(["DF-CLM-0612-L1", "DF-CLM-0615-L1"]), linesOf(w, a.id), w, f);
    expect(docs(yes)).toEqual([["customer_credit_note", 84_857.14, 4_242.86, 89_100], ["principal_fund_draw", 48_368.57, 0, 48_368.57], ["distributor_share", 33_942.86, 0, 33_942.86], ["margin_adjustment", 2_545.71, 0, 2_545.71]]);
    const no = previewRound(a, rl(["DF-CLM-0612-L1", "DF-CLM-0615-L1"]), linesOf(w, a.id), w, f === null ? null : { ...f, available: 0 });
    expect(docs(no)[1]).toEqual(["principal_debit_note", 48_368.57, 2_418.43, 50_787]);
  });
});

describe("posting sets: rounds, idempotency and reversal before post (D67)", () => {
  const w = buildSeedWorld();
  const sets = w.settlements.map((s) => s.postingSet as PostingSetFields);
  it("numbers the next round: Summer Chill R2 attempt 2 (R1 posted, R2 A1 reversed); 0144 R1 A3; 0131 R2", () => {
    expect([nextPostingRound(sets, "PRM-2026-0142"), nextPostingRound(sets, "PRM-2026-0144"), nextPostingRound(sets, "PRM-2026-0131"), nextPostingRound(sets, "PRM-2026-0161")]).toEqual([
      { round: 2, attempt: 2 }, { round: 1, attempt: 3 }, { round: 2, attempt: 1 }, { round: 1, attempt: 1 }
    ]);
  });
  it("parks once per key: a repeat writes nothing; a reversed attempt is refused and the next attempt parks", () => {
    expect(postingIdempotencyKey("PRM-2026-0142", 2, 2, "park")).toBe("PRM-2026-0142:R2:A2:park");
    expect(parkDecision(sets, "PRM-2026-0142", 2, 2)).toEqual({ action: "park", key: "PRM-2026-0142:R2:A2:park" });
    expect(parkDecision(sets, "PRM-2026-0142", 2, 1)).toMatchObject({ action: "refuse" });
    expect(parkDecision(sets, "PRM-2026-0142", 1, 1)).toMatchObject({ action: "repeat" });
  });
  it("posts a parked set; posting again is a no-op; a reversed set is refused; a posted set cannot be reversed", () => {
    const sc = activity(w, "PRM-2026-0142");
    const preview = previewRound(sc, round2(w), linesOf(w, sc.id), w, fundPosition(sc, w));
    const parked = postingSetFrom(preview, { setId: "STL-2026-0324", activity: sc, round: 2, attempt: 2, parkStatus: "parked", creditNoteId: "CN-2026-0424", preRebase: false, parkedAt: "2026-09-24T15:00:00+04:00", postedAt: null, postedById: null, customerAccount: "STA-2001" });
    expect([parked.idempotencyKey, parked.erpDocNumbers, parked.lines.map((l) => l.document)]).toEqual([
      "PRM-2026-0142:R2:A2:park", "CN-2026-0424 · SIM-FD-2026-0324 · SIM-DS-2026-0324 · SIM-MA-2026-0324", ["customer_credit_note", "principal_fund_draw", "distributor_share", "margin_adjustment"]
    ]);
    expect(postDecision(parked)).toEqual({ action: "post", key: "PRM-2026-0142:R2:A2:post" });
    expect(postDecision({ ...parked, parkStatus: "posted" })).toEqual({ action: "repeat", key: "PRM-2026-0142:R2:A2:post" });
    expect(postDecision(find(w.settlements, "STL-2026-0318").postingSet as PostingSetFields)).toEqual({ action: "refuse", reason: "A reversed posting set cannot be posted (D67)." });
    expect(reverseDecision(parked).ok).toBe(true);
    expect(reverseDecision({ parkStatus: "posted" }).ok).toBe(false);
    expect(postingSetFrom(preview, { setId: "STL-X", activity: sc, round: 2, attempt: 2, parkStatus: "not_parked", creditNoteId: null, preRebase: false, parkedAt: null, postedAt: null, postedById: null, customerAccount: null }).erpDocNumbers).toBeNull();
  });
});

describe("claim packs sum posted rounds only (T3.2-10)", () => {
  it("CP-2026-014 is 22,800 (Round 1, pre-rebase) before Act 3, and 444,200 once Round 2 posts: price-off 300,200, display 144,000, evidence 100%", () => {
    const w = buildSeedWorld();
    expect(postedRoundFigures(w, "CP-2026-014")).toMatchObject({ amount: 22_800, postingSetIds: ["STL-2026-0306"] });
    // Act 3: the retailer's photo proves Motor City; 144,000 settles on the display line; Round 2 posts.
    const motorCity = find(w.stores, "st-pg-motor-city");
    const template = find(w.evidence, "EV-2026-0142-al-barsha");
    w.evidence.push({ ...structuredClone(template), id: "EV-N-0001", visitId: null, storeId: motorCity.id, capturedAt: "2026-08-12T10:00:00+04:00", capturedBy: { kind: "retailer", personId: "ps-faisal" }, lat: motorCity.lat, lng: motorCity.lng, geofence: "inside" });
    Object.assign(find(w.claimLines, "DN-PG-2291-L4"), { acceptedAmount: 144_000, recoveredAmount: 24_000 });
    const sc = activity(w, "PRM-2026-0142");
    const preview = previewRound(sc, round2(w), linesOf(w, sc.id), w, fundPosition(sc, w));
    const postingSet = postingSetFrom(preview, { setId: "STL-2026-0324", activity: sc, round: 2, attempt: 2, parkStatus: "posted", creditNoteId: "CN-2026-0424", preRebase: false, parkedAt: "2026-09-24T15:00:00+04:00", postedAt: "2026-09-24T15:10:00+04:00", postedById: "ps-arjun", customerAccount: "STA-2001" });
    w.settlements.push({ id: "STL-2026-0324", claimId: "DN-PG-2291", allocations: round2(w).map((l) => ({ lineId: l.lineId, amount: l.gross })), amount: 421_400, approvedBy: { kind: "human", personId: "ps-arjun" }, approvedAt: "2026-09-24T15:10:00+04:00", status: "posted", erpPosting: "posted", creditNoteId: "CN-2026-0424", postingSet });
    const f = postedRoundFigures(w, "CP-2026-014");
    expect([f.amount, f.evidenceCoverage, f.meetsCoveragePolicy, f.postingSetIds]).toEqual([444_200, 1, true, ["STL-2026-0306", "STL-2026-0324"]]);
    expect(f.byMechanic).toEqual([{ mechanicId: "mech-price-off", amount: 300_200 }, { mechanicId: "mech-display", amount: 144_000 }]);
    expect(f.rounds.map((r) => [r.round, r.gross, r.preRebase])).toEqual([[1, 22_800, true], [2, 421_400, false]]);
  });
  it("never counts the reversed overnight sets", () => {
    const w = buildSeedWorld();
    expect(roundLinesOf(find(w.settlements, "STL-2026-0318"), w.claimLines).map((l) => l.gross)).toEqual([99_400, 78_000, 100_000]);
    expect(postedRoundFigures(w, "CP-2026-014").postingSetIds).not.toContain("STL-2026-0318");
  });
});
