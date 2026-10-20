// Phase 5 services (rebase T5.2; design §2.8, §2.9; PHASE45-FLOWS.md), shared by both stores: the demo store, and the
// Kissflow services over the simulated Kissflow (which enforces the step rights of the blueprint). One case per new
// write, walking the side trip on the seed: the agreement at level 2 → principal → Active → the Rebate Accruer → the
// settlement through finance review, posting approval (a person) and the simulated ERP; the builder with the gate, the
// send-back, the principal's dispute and supersede; terminate and expiry. A fresh read must agree.
import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import type { AgreementInput } from "./contracts";
import { ServiceError } from "./contracts";
import type { ServicesFactory } from "./factories";

async function refused(p: Promise<unknown>, text?: RegExp): Promise<void> {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e, "expected a refusal").toBeInstanceOf(ServiceError);
  if (text !== undefined) expect((e as Error).message).toMatch(text);
}
const D = (d: string, t = "00:00") => `${d}T${t}:00+04:00`;

const renewal = (patch: Partial<AgreementInput> = {}): AgreementInput => ({
  byPersonId: "ps-arjun", title: "Halden × Palmgate renewal 2026–27", kind: "renewal", principalId: "pr-halden", customerAccountId: "rp-palmgate", accountLevel: "chain", settlementAccount: "STA-2001",
  salesUnitIds: ["su-central"], routingSalesUnitId: "su-central", start: D("2026-10-01"), end: D("2027-09-30"), rebateBase: "net_excl_excise", vatBasis: "excluding",
  terms: [
    { title: "Gondola end display", elementId: "EL-VIS-GONDOLA", calcType: "fixed", slabFrom: null, slabTo: null, ratePct: null, fixedAnnualAmount: 132_000, fundedBy: "principal", sharedPrincipalPct: null, frequency: "monthly" },
    { title: "Loyalty rebate", elementId: "EL-REB-LOYALTY", calcType: "slab", slabFrom: 0, slabTo: 2_000_000, ratePct: 0.75, fixedAnnualAmount: null, fundedBy: "shared", sharedPrincipalPct: 60, frequency: "monthly" },
    { title: "Loyalty rebate", elementId: "EL-REB-LOYALTY", calcType: "slab", slabFrom: 2_000_000, slabTo: null, ratePct: 1.25, fixedAnnualAmount: null, fundedBy: "shared", sharedPrincipalPct: 60, frequency: "monthly" }
  ],
  annexure: [{ termIndex: 0, elementId: "EL-VIS-GONDOLA", title: "Gondola end display · execution", numberOfDisplays: 28, regionBranch: "All 14 Palmgate hypermarkets" }],
  ...patch
});

export function phase5Contract(f: ServicesFactory): void {
  describe(`Phase 5 services (T5.2), ${f.name}`, () => {
    it("agreement → monthly accrual: Tariq approves level 2, the principal approves, the Accruer accrues July and August once; a fresh read agrees", async () => {
      const svc = f.make();
      await refused(svc.agreements.approve("AGR-ORC-DUN-001", { byPersonId: "ps-nadia" }), /does not hold level 2 .* Tariq Al Mansoori does/);
      const l2 = await svc.agreements.approve("AGR-ORC-DUN-001", { byPersonId: "ps-tariq" });
      expect([l2.stageCode, l2.levels[1]?.approvedById]).toEqual(["AGR.PRINCIPAL", "ps-tariq"]);
      await refused(svc.agreements.principalDecide("AGR-ORC-DUN-001", { byPersonId: "ps-daniel", decision: "approve" }), /only Orchardline Snacks decides its own agreements/);
      const on = await svc.agreements.principalDecide("AGR-ORC-DUN-001", { byPersonId: "ps-claire", decision: "approve" });
      expect([on.stageCode, on.terms.map((t) => t.nextAccrualDate?.slice(0, 10))]).toEqual(["AGR.ACTIVE", ["2026-08-01", "2026-08-01", "2026-08-01", "2027-01-01"]]);
      const run = await svc.agreements.runAccruer({ byPersonId: "ps-arjun", trigger: "run_now" });
      expect([run.ran, run.accruals.length, run.settlements.map((x) => [x.periodKey, x.stageCode, x.totalBase])]).toEqual([true, 6, [["2026-07", "REB.FIN", 12_226.96], ["2026-08", "REB.FIN", 28_074.88]]]);
      expect(run.accruals.filter((r) => r.basis === "sales").map((r) => r.amountBase)).toEqual([8_226.96, 0, 0, 24_074.88]);
      expect((await svc.agreements.runAccruer({ byPersonId: "ps-arjun", trigger: "catch_up" })).ran).toBe(false);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect((await again.agreements.get("AGR-ORC-DUN-001"))?.stageCode).toBe("AGR.ACTIVE");
      expect((await again.agreements.settlements({ agreementId: "AGR-ORC-DUN-001" })).map((x) => [x.settlementKey, x.accrualIds.length])).toEqual([["AGR-ORC-DUN-001:2026-07", 3], ["AGR-ORC-DUN-001:2026-08", 3]]);
      expect((await again.agreements.accruals({ agreementId: "AGR-ORC-DUN-001" })).length).toBe(6);
    });

    it("rebate settlement: finance review parks the split, a send-back reverses it, a person posts it, the ERP references complete it; a fresh read agrees", async () => {
      const svc = f.make();
      await refused(svc.agreements.reviewSettlement("REB-2026-0003", { byPersonId: "ps-arjun" }), /Claims Analyst/);
      const parked = await svc.agreements.reviewSettlement("REB-2026-0003", { byPersonId: "ps-mariam", comments: "Band 3 on the August sell-in." });
      expect([parked.stageCode, parked.postingSets.length, parked.postingSets[0]?.parkStatus, parked.postingSets[0]?.lines.map((l) => l.document)]).toEqual(["REB.POST_APPR", 1, "parked", ["customer_credit_note", "principal_debit_note", "distributor_share", "margin_adjustment"]]);
      await refused(svc.agreements.decideSettlement("REB-2026-0003", { byPersonId: "ps-arjun", decision: "send_back" }), /Say why/);
      const back = await svc.agreements.decideSettlement("REB-2026-0003", { byPersonId: "ps-arjun", decision: "send_back", note: "Attach the gondola photos first." });
      expect([back.stageCode, back.postingSets[0]?.parkStatus]).toEqual(["REB.FIN", "reversed"]);
      await svc.agreements.reviewSettlement("REB-2026-0003", { byPersonId: "ps-mariam", comments: "Photos attached." });
      const posted = await svc.agreements.decideSettlement("REB-2026-0003", { byPersonId: "ps-arjun", decision: "approve" });
      expect([posted.stageCode, posted.postingSets.map((p) => [p.attempt, p.parkStatus]), posted.erpDocNumbers?.startsWith("SIM-CN-REB-2026-0003-A2")]).toEqual(["REB.ERP", [[1, "reversed"], [2, "posted"]], true]);
      const done = await svc.agreements.completeSettlement("REB-2026-0003", { byPersonId: "ps-arjun" });
      expect(done.stageCode).toBe("REB.DONE");
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      const x = (await again.agreements.settlements()).find((s) => s.id === "REB-2026-0003");
      expect([x?.stageCode, x?.postingSets.map((p) => p.parkStatus), x?.reviewedById]).toEqual(["REB.DONE", ["reversed", "posted"], "ps-mariam"]);
      expect((await again.agreements.accruals({ settlementId: "REB-2026-0003" })).every((r) => r.status === "settled")).toBe(true);
    });

    it("the builder: the gate refuses overlapping bands; a send-back, the principal's dispute and the resubmit; activation supersedes the agreement with the same combo key", async () => {
      const svc = f.make();
      const bad = renewal();
      await refused(svc.agreements.create({ ...bad, terms: bad.terms.map((t, i) => (i === 2 ? { ...t, slabFrom: 1_500_000 } : t)) }), /overlap/);
      const a = await svc.agreements.create({ ...renewal(), submit: true });
      expect([a.id, a.stageCode, a.levels.map((l) => l.approverIds), a.principalApprovalRequired, a.terms.length, a.annexure.length]).toEqual(["AGR-HAL-PAL-002", "AGR.L1", [["ps-nadia"], ["ps-tariq"]], true, 3, 1]);
      const back = await svc.agreements.sendBack(a.id, { byPersonId: "ps-nadia", note: "Show the second band's rate in the annexure." });
      expect([back.stageCode, back.sendBackCount]).toEqual(["AGR.DRAFT", 1]);
      await svc.agreements.submit(a.id, { byPersonId: "ps-arjun" });
      await svc.agreements.approve(a.id, { byPersonId: "ps-nadia" });
      await svc.agreements.approve(a.id, { byPersonId: "ps-tariq" });
      const disputed = await svc.agreements.principalDecide(a.id, { byPersonId: "ps-daniel", decision: "dispute", reason: "The gondola fee was agreed at AED 120,000." });
      expect([disputed.stageCode, disputed.principalDecision?.outcome]).toEqual(["AGR.PRINCIPAL_RET", "disputed"]);
      const re = await svc.agreements.submit(a.id, { byPersonId: "ps-arjun" });
      expect([re.stageCode, re.levels.map((l) => l.approvedById)]).toEqual(["AGR.L1", [null, null]]);
      await svc.agreements.approve(a.id, { byPersonId: "ps-nadia" });
      await svc.agreements.approve(a.id, { byPersonId: "ps-tariq" });
      const active = await svc.agreements.principalDecide(a.id, { byPersonId: "ps-daniel", decision: "approve" });
      expect([active.stageCode, active.supersedes]).toEqual(["AGR.ACTIVE", "AGR-HAL-PAL-001"]);
      const old = await svc.agreements.get("AGR-HAL-PAL-001");
      expect([old?.stageCode, old?.superseded, old?.supersededBy]).toEqual(["AGR.CLOSED", true, a.id]);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect([(await again.agreements.get(a.id))?.stageCode, (await again.agreements.get("AGR-HAL-PAL-001"))?.stageCode, (await again.agreements.get(a.id))?.terms.length]).toEqual(["AGR.ACTIVE", "AGR.CLOSED", 3]);
    });

    it("terminate: accruals stop after the terminate date; the next run accrues the final period and expires it", async () => {
      const svc = f.make();
      await refused(svc.agreements.terminate("AGR-HAL-PAL-001", { byPersonId: "ps-arjun", date: D("2026-09-15"), reason: "" }), /Say why/);
      const t = await svc.agreements.terminate("AGR-HAL-PAL-001", { byPersonId: "ps-arjun", date: D("2026-09-15"), reason: "Palmgate moved the chilled range to a new supplier." });
      expect([t.terminated, t.terminateDate?.slice(0, 10), t.stageCode]).toEqual([true, "2026-09-15", "AGR.ACTIVE"]);
      const later = await f.reopen(svc, D("2026-10-02", "09:00"));
      const run = await later.agreements.runAccruer({ byPersonId: "ps-arjun", trigger: "catch_up" });
      const sep = run.settlements.find((x) => x.agreementId === "AGR-HAL-PAL-001");
      expect([run.expired, sep?.periodKey, sep?.periodEnd.slice(0, 10)]).toEqual([["AGR-HAL-PAL-001"], "2026-09", "2026-09-15"]);
      expect((await later.agreements.get("AGR-HAL-PAL-001"))?.stageCode).toBe("AGR.EXPIRED");
    });
  });
}
