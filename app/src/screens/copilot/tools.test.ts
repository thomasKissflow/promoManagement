import { describe, expect, it } from "vitest";
import { envelopePosition, exceptionQueue, forecastPromotion, overClaimsByPartner, reviewablePromotionIds, upliftReview } from "@/domain/engines";
import { formatAed, formatPct } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { cockpitView } from "../executive/cockpit.logic";
import { overnightWork } from "../shared/agentActivity.logic";
import { mechanicReturns } from "../shared/returns.logic";
import { ACT1_QUESTION, matchSuggestion, rulesAnswer, suggestionsFor } from "./suggestions";
import { modelView, runTool, scopeWorld, TOOL_DECLARATIONS, TOOL_NAMES, type ToolContext } from "./tools";

const NOW = DEMO_DESIGN_NOW;
const w = buildSeedWorld();
const ctx = (role: ToolContext["role"] = "executive", scope: ToolContext["scope"] = {}): ToolContext => ({ role, asOf: NOW, realAsOf: NOW, scope });

describe("copilot tools on the seed: the same figures the engines compute", () => {
  it("declares eight tools to the model, each with a name and a description", () => {
    expect(TOOL_NAMES).toEqual(["over_claims_by_partner", "envelope_position", "exception_queue", "promotion_summary", "claim_status", "disputes_due", "agent_runs", "top_mechanics_by_return"]);
    expect(TOOL_DECLARATIONS.every((d) => d.description.length > 20)).toBe(true);
  });

  it("over-claims: Act 1's answer, Palmgate AED 69,000 then Souqline 6,000 then Dunefresh 3,400, as the engine and the cockpit say", () => {
    const r = runTool("over_claims_by_partner", { period: "last_90_days" }, w, ctx());
    const engine = overClaimsByPartner(w, { from: toDubaiIso(Date.parse(NOW) - 90 * DAY_MS), to: NOW }).filter((x) => x.amount > 0);
    expect(r.chart?.data.map((d) => [d.key, d.value])).toEqual(engine.map((e) => [e.partnerId, e.amount]));
    expect(r.chart?.data.map((d) => [d.label, d.display])).toEqual([
      ["Palmgate Hypermarkets", "AED 69,000"],
      ["Souqline Cash & Carry", "AED 6,000"],
      ["Dunefresh Supermarkets", "AED 3,400"]
    ]);
    expect(r.chart?.data.map((d) => d.value)).toEqual(cockpitView(w, NOW, NOW).overClaims.map((o) => o.amount));
    expect(r.summary[0]).toBe("Palmgate Hypermarkets over-claimed most in the last 90 days: AED 69,000, then Souqline Cash & Carry AED 6,000 and Dunefresh Supermarkets AED 3,400.");
    expect(r.sources[0]).toMatchObject({ kind: "claim", id: "DN-PG-2291", href: "/executive/money-trail/DN-PG-2291" });
    expect(r.actions).toEqual([expect.objectContaining({ kind: "open", href: "/executive/money-trail/DN-PG-2291" })]);
    expect(modelView(r)).toMatchObject({ period: "last 90 days", total: formatAed(69_000 + 6_000 + 3_400) });
  });

  it("envelope position: every envelope's committed share and availability from the envelope engine", () => {
    const r = runTool("envelope_position", {}, w, ctx("finance"));
    expect(r.chart?.data).toHaveLength(w.supportEnvelopes.length);
    for (const e of w.supportEnvelopes) {
      const pos = envelopePosition(e, w);
      const d = r.chart?.data.find((x) => x.key === e.id);
      expect(d?.value).toBe(pos.utilisation);
      expect(d?.display).toBe(`${formatPct(pos.utilisation, 1)} committed`);
      expect(d?.note).toBe(`${formatAed(pos.available)} available of ${formatAed(pos.cap)}`);
    }
    const halden = runTool("envelope_position", { brandOwner: "halden" }, w, ctx("finance"));
    expect(halden.chart?.data.map((d) => d.key)).toEqual(["env-hal-fy26h2", "env-hal-fy27h1"]);
    expect(runTool("envelope_position", { brandOwner: "Nobody" }, w, ctx("finance")).ok).toBe(false);
  });

  it("exception queue: the 36,000 gate hold and the 22,800 duplicate, AED 58,800 at risk, with a draft-dispute action for the Claims Analyst only", () => {
    const r = runTool("exception_queue", {}, w, ctx("claims"));
    expect(r.chart?.data.map((d) => [d.key, d.value])).toEqual(exceptionQueue(w).map((x) => [x.claimLineId, x.valueAtRisk]));
    expect(r.data).toMatchObject({ lines: 2, totalAtRisk: "AED 58,800" });
    const dispute = r.actions.find((a) => a.kind === "draft_dispute");
    expect(dispute).toMatchObject({ claimId: "DN-PG-2291", lineIds: ["DN-PG-2291-L4", "DN-PG-2291-L5"], amount: 58_800, href: "/claims/inbox/DN-PG-2291?draft=DN-PG-2291-L4,DN-PG-2291-L5" });
    expect(r.actions.length).toBeLessThanOrEqual(2);
    expect(runTool("exception_queue", {}, w, ctx("executive")).actions.some((a) => a.kind === "draft_dispute")).toBe(false);
  });

  it("promotion summary: the measured uplift for a reviewed promotion, the forecast for a plan", () => {
    const reviewed = runTool("promotion_summary", { promotion: "summer chill" }, w, ctx("trade"));
    const u = upliftReview(w, "PRM-2026-0142");
    expect(reviewable()).toContain("PRM-2026-0142");
    expect(reviewed.data).toMatchObject({ id: "PRM-2026-0142", uplift: formatPct(u.upliftPct, 1), roi: formatPct(u.roi, 1), plannedSpend: formatAed(w.promotions.find((p) => p.id === "PRM-2026-0142")?.plannedSpend ?? 0) });
    expect(reviewed.sources[0]).toMatchObject({ kind: "promotion", href: "/trade/promotions/PRM-2026-0142" });
    const plan = runTool("promotion_summary", { promotion: "PRM-2027-0007" }, w, ctx("approver"));
    const f = forecastPromotion(w, "PRM-2027-0007", { asOf: NOW });
    expect(plan.data).toMatchObject({ name: "Ramadan Hydration 2027", incrementalPoint: `${Math.round(f.incrementalUnits.point).toLocaleString("en-US")} cases`, roiPoint: formatPct(f.roi.point, 1) });
    expect(runTool("promotion_summary", { promotion: "summer" }, w, ctx("trade")).ok).toBe(false);
  });

  it("claim status: DN-PG-2291's totals from the claim record, and its disputable lines", () => {
    const r = runTool("claim_status", { claim: "dn-pg-2291" }, w, ctx("claims"));
    expect(r.data).toMatchObject({ claim: "DN-PG-2291", retailer: "Palmgate Hypermarkets", claimed: "AED 468,200", accepted: "AED 277,400", undecided: "AED 190,800" });
    expect(r.chart?.data.map((d) => d.key)).toEqual(["accepted", "undecided"]);
    expect(r.actions.map((a) => a.kind)).toEqual(["open", "draft_dispute"]);
    const none = runTool("claim_status", {}, w, ctx("claims"));
    expect(none.data.openClaims).toEqual(expect.arrayContaining([expect.objectContaining({ claim: "DN-PG-2291" })]));
  });

  it("disputes due: the open disputes, soonest reply first, with the SLA clock", () => {
    const r = runTool("disputes_due", {}, w, ctx("claims"));
    expect((r.data.disputes as Array<{ dispute: string }>).map((d) => d.dispute)).toEqual(["DSP-2026-027", "DSP-2026-029", "DSP-2026-030"]);
    expect(r.data.total).toBe(formatAed(2_200 + 25_000 + 6_000));
    expect(r.sources[0]).toMatchObject({ kind: "dispute", href: "/claims/disputes/DSP-2026-027" });
    expect((runTool("disputes_due", { withinDays: 3 }, w, ctx("claims")).data.disputes as unknown[]).length).toBe(2);
  });

  it("agent runs: overnight tells Act 1's sentence; a role outside the distributor is refused", () => {
    const r = runTool("agent_runs", { window: "overnight" }, w, ctx());
    const night = overnightWork(w, NOW);
    expect(r.summary[0]).toBe("Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue.");
    expect(r.data.runs).toBe(night.runs.length);
    expect(sumBars(r.chart?.data)).toBe(night.runs.length);
    const settler = runTool("agent_runs", { window: "overnight", agent: "straight-through settler" }, w, ctx());
    expect(settler.data.runs).toBe(night.runs.filter((x) => x.agent === "straight_through_settler").length);
    expect(runTool("agent_runs", {}, w, ctx("retail", { partnerId: "rp-palmgate" })).ok).toBe(false);
  });

  it("top mechanics: incremental cases per AED 1,000 from the uplift engine, ranked", () => {
    const r = runTool("top_mechanics_by_return", { limit: 3 }, w, ctx("trade"));
    const rows = mechanicReturns(w, reviewable()).slice(0, 3);
    expect(r.chart?.data.map((d) => [d.key, d.value])).toEqual(rows.map((m) => [m.mechanicId, m.casesPerThousand]));
    expect(r.chart?.data[0].display).toBe(`${rows[0].casesPerThousand.toFixed(1)} per AED 1,000`);
  });

  it("scopes an external role to its organisation: Palmgate's desk sees only Palmgate", () => {
    const scope = { partnerId: "rp-palmgate" };
    const r = runTool("over_claims_by_partner", {}, w, ctx("retail", scope));
    expect(r.chart?.data.map((d) => d.label)).toEqual(["Palmgate Hypermarkets"]);
    expect((runTool("disputes_due", {}, w, ctx("retail", scope)).data.disputes as Array<{ with: string }>).every((d) => d.with === "Palmgate Hypermarkets")).toBe(true);
    expect(runTool("envelope_position", {}, w, ctx("retail", scope)).ok).toBe(false);
    expect(scopeWorld(w, { principalId: "pr-halden" }).supportEnvelopes.map((e) => e.principalId)).toEqual(["pr-halden", "pr-halden"]);
  });

  it("refuses an unknown tool and survives bad arguments", () => {
    expect(runTool("delete_everything", {}, w, ctx()).ok).toBe(false);
    expect(runTool("top_mechanics_by_return", { limit: "lots" }, w, ctx()).args).toEqual({ limit: 5 });
    expect(runTool("claim_status", "not an object", w, ctx()).ok).toBe(true);
  });
});

describe("suggested questions", () => {
  it("gives the Executive Act 1's question, answered from the tool with no model", () => {
    const list = suggestionsFor("executive", w, ctx());
    expect(list[0].question).toBe(ACT1_QUESTION);
    expect(ACT1_QUESTION).toBe("Which retailer over-claimed most this quarter?");
    const r = rulesAnswer(list[0], w, ctx());
    expect(r.chart?.data.map((d) => d.display)).toEqual(["AED 69,000", "AED 6,000", "AED 3,400"]);
    expect(matchSuggestion("which retailer over-claimed most this quarter", list)?.id).toBe("over-claims");
  });
  it("names records from the role's own data", () => {
    expect(suggestionsFor("claims", w, ctx("claims")).map((s) => s.question)).toContain("Where does claim DN-PG-2291 stand?");
    expect(suggestionsFor("retail", w, ctx("retail", { partnerId: "rp-palmgate" })).map((s) => s.question)).toContain("Where does claim DN-PG-2291 stand?");
    expect(suggestionsFor("retail", w, ctx("retail", { partnerId: "rp-souqline" })).map((s) => s.question)).toContain("Where does claim SQ-DN-3290 stand?");
    for (const role of ["executive", "claims", "trade", "finance", "approver", "field", "principal", "retail", "admin"] as const) {
      const list = suggestionsFor(role, w, ctx(role, role === "principal" ? { principalId: "pr-halden" } : role === "retail" ? { partnerId: "rp-palmgate" } : {}));
      expect(list.length).toBeGreaterThan(0);
      for (const s of list) expect(rulesAnswer(s, w, ctx(role, role === "principal" ? { principalId: "pr-halden" } : role === "retail" ? { partnerId: "rp-palmgate" } : {})).summary.length).toBeGreaterThan(0);
    }
  });
});

function reviewable() {
  return reviewablePromotionIds(w, NOW);
}
function sumBars(data: Array<{ value: number }> | undefined) {
  return (data ?? []).reduce((a, d) => a + d.value, 0);
}
