// Trade Marketing's execution and proof per activity line (rebase T3.4, design v2 §2.4 ACT.EXEC / EXEC_LATE, the finance
// rework arms the initiator holds (FIN_PROOF, FIN_MD, FIN_RET) and ACT.P_DISPUTE_INIT; §5 Activity Initiator; D56, D63).
// Per line: invoice no., contract no., gross claim with base and tax at the line's own rate, the proof reference and its
// status, the type's proof rule for the line, the cap (D56), the gate's issues and the anomalies; Proof_Due_Date and
// whether it is overdue. In the proof and master data arms the Exception Queue Worker's re-check decides when the arm
// may return; in the finance return arm the levels of record that will re-approve are shown first. Pure view model.
import {
  activityLineAnomalies, activityProofGate, capturedInWindow, isTradeActivity, lineClaimCap, lineProofRule, proofRefRequired, projectLineClaims, reapprovalFlags, reapprovalSteps, reworkRecheck, settingValue,
  type LineCap, type LineClaimEdit, type LineProofRule, type ProofGateResult, type ReapprovalStep, type ReworkArm, type ReworkRecheckDecision, type ReworkWorld
} from "@/domain/engines";
import { ACTIVITY_LABELS, type ActivityLineClaim, type ActivityStageCode, type AgentPolicy, type Id, type TradeActivity, type World } from "@/domain/types";
import { formatDateTime } from "@/lib/format";
import { addDays } from "@/lib/time";
import { actingAs, actingAtStage, spineOf, stageLabel, type ActingAs, type SpineStep } from "../shared/activity.logic";
import { isSimulatedEvidence, isUsablePhoto } from "../shared/fieldActivity.logic";

export const PROOF_RECORD_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "brands", "disputes", "storeVisits", "activityTypes", "stores",
  "people", "retailPartners", "principals", "stageMap", "policySettings", "agentPolicies", "activity", "disputeRoutes"
] as const;
export type ProofRecordSlice = Pick<World, (typeof PROOF_RECORD_KEYS)[number]>;

/** Where the initiator works on the claim and its proof. */
export const PROOF_STAGES: readonly ActivityStageCode[] = ["ACT.EXEC", "ACT.EXEC_LATE"];
/** The finance rework arms the initiator holds (FIN_MD is shared with level 1 of record). */
export const INITIATOR_ARMS: readonly ActivityStageCode[] = ["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET"];

export const RULE_LABEL: Record<LineProofRule, string> = {
  photo: "A verified shelf photo at the store",
  sell_out: "Sell-out in the window",
  invoice: "Invoices in the window",
  document: "A document reference"
};

const DAY = 86_400_000;
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** The arms open in the finance rework. */
export function armsOf(p: TradeActivity): ActivityStageCode[] {
  const arms = p.tradeActivity.finance.openArms ?? [];
  if (arms.length > 0) return [...arms];
  return ["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"].includes(p.tradeActivity.stageCode) ? [p.tradeActivity.stageCode] : [];
}

export interface ProofDue {
  at: string;
  overdue: boolean;
  /** Proof_Due_Date is written at execution; until then it is the end date plus proof.graceDays. */
  recorded: boolean;
  text: string;
}

/** Proof_Due_Date and how far off it is. */
export function proofDue(p: TradeActivity, w: Pick<World, "policySettings">, asOf: string): ProofDue {
  const recorded = p.tradeActivity.proofDueAt !== null;
  const at = p.tradeActivity.proofDueAt ?? addDays(p.end, settingValue(w.policySettings, "proof.graceDays"));
  const left = Date.parse(at) - Date.parse(asOf);
  const overdue = left < 0;
  return { at, overdue, recorded, text: overdue ? `Proof overdue by ${days(Math.max(1, Math.floor(-left / DAY)))}` : Math.floor(left / DAY) === 0 ? "Proof due today" : `Proof due in ${days(Math.floor(left / DAY))}` };
}

export interface ProofListItem {
  id: Id;
  name: string;
  partnerName: string;
  stageLabel: string;
  /** What the initiator does here. */
  task: string;
  claimed: number | null;
  due: ProofDue | null;
  via: "execution" | "deduction";
}

/** The activities whose claim, proof, rework arm or principal dispute is with the initiator, the proof due first. */
export function proofList(w: ProofRecordSlice, asOf: string): ProofListItem[] {
  return w.promotions
    .filter(isTradeActivity)
    .flatMap((p): ProofListItem[] => {
      const ta = p.tradeActivity;
      const arms = armsOf(p).filter((a) => INITIATOR_ARMS.includes(a));
      const atExec = PROOF_STAGES.includes(ta.stageCode);
      const init = ta.stageCode === "ACT.P_DISPUTE_INIT";
      if (!atExec && arms.length === 0 && !init) return [];
      const task = init ? "Review the principal's dispute" : arms.length > 0 ? arms.map((a) => stageLabel(w, a)).join(" and ") : ta.deduction.claimSource === "deduction" ? "Claimed through a deduction" : "Claim the lines and attach proof";
      return [
        {
          id: p.id, name: p.name, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, stageLabel: stageLabel(w, ta.stageCode), task, claimed: ta.finance.claimTotalGross,
          due: atExec ? proofDue(p, w, asOf) : null, via: ta.deduction.claimSource
        }
      ];
    })
    .sort((a, b) => (a.due?.at ?? "9").localeCompare(b.due?.at ?? "9") || a.id.localeCompare(b.id));
}

export interface ProofLineView {
  lineId: Id;
  item: string;
  mechanic: string;
  lineType: string;
  rule: LineProofRule;
  ruleLabel: string;
  refRequired: boolean;
  cap: LineCap;
  amountInclTax: number;
  ratePct: number;
  claim: ActivityLineClaim;
  proofStatus: string;
  /** The gate's issues on this line as it stands. */
  issues: string[];
  anomalies: string[];
  /**
   * Act 9: the proof captured at the shelf, on the line it proves. For a photo-rule line at one store, the verified
   * photos at that store inside the window (M9: a pending, failed or out-of-geofence photo is not proof); null otherwise.
   */
  shelf: ShelfProof | null;
}

export interface ShelfProof {
  verified: number;
  latest: { at: string; byName: string; simulated: boolean } | null;
  /** "1 verified shelf photo · latest 4 Mar 2027, 10:40 by Joel Fernandes", or "No verified shelf photo yet". */
  text: string;
}

export interface ArmTask {
  code: ActivityStageCode;
  label: string;
  acting: ActingAs | null;
  recheck: ReworkRecheckDecision | null;
}

export interface ProofRecordView {
  activity: TradeActivity;
  partnerName: string;
  principalName: string;
  stageLabel: string;
  spine: SpineStep[];
  atExecution: boolean;
  via: "execution" | "deduction";
  viaNote: string;
  due: ProofDue | null;
  typeProof: string;
  lines: ProofLineView[];
  /** Photo-rule lines with a verified shelf photo, of all photo-rule lines at a store (Act 9's proof on the line). */
  shelfCoverage: { proven: number; of: number } | null;
  gate: ProofGateResult;
  acting: ActingAs | null;
  arms: ArmTask[];
  /** The levels of record that re-approve after the finance return (with the co-funding as it stands). */
  reapprovals: ReapprovalStep[];
  financeDecision: string | null;
  financeComments: string | null;
}

const exceptionPolicy = (w: Pick<World, "agentPolicies">): AgentPolicy => w.agentPolicies.find((x) => x.agent === "exception_worker") ?? { id: "default-exception_worker", agent: "exception_worker", enabled: true, values: {} };

/** The world with the edits on the activity's lines, for a re-check or the gate before the edit is written. */
export function withEdits<W extends Pick<World, "promotionLines">>(w: W, edits: readonly LineClaimEdit[]): W {
  return edits.length === 0 ? w : { ...w, promotionLines: projectLineClaims(w.promotionLines, edits) };
}

/** The Exception Queue Worker's re-check of an arm, on the lines as they would stand after the edits. */
export function recheckWith(w: ProofRecordSlice, p: TradeActivity, arm: ReworkArm, edits: readonly LineClaimEdit[]): ReworkRecheckDecision {
  return reworkRecheck(withEdits(w, edits) as ReworkWorld, p, arm, exceptionPolicy(w));
}

/**
 * The shelf photos at one store for the activity, inside its window: the verified ones are proof; a photo the check did
 * not pass (an old price tag, a missing SKU, still pending) is said with what it found, so the line shows why it is not proven.
 */
export function shelfProof(w: Pick<World, "evidence" | "people">, p: TradeActivity, storeId: Id): ShelfProof {
  const inWindow = w.evidence.filter((e) => e.promotionId === p.id && e.storeId === storeId && capturedInWindow(e.capturedAt, p)).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  const photos = inWindow.filter((e) => isUsablePhoto(e, p));
  const nameOf = (id: Id) => w.people.find((x) => x.id === id)?.name ?? id;
  const last = photos[0];
  const latest = last === undefined ? null : { at: last.capturedAt, byName: nameOf(last.capturedBy.personId), simulated: isSimulatedEvidence(last) };
  const unproven = inWindow.find((e) => !isUsablePhoto(e, p));
  const why =
    unproven === undefined
      ? ""
      : ` · ${formatDateTime(unproven.capturedAt)} by ${nameOf(unproven.capturedBy.personId)}: ${
          unproven.source === "pending" ? "check pending" : unproven.geofence === "outside" ? "outside the geofence" : unproven.verdicts.filter((v) => v.state !== "pass").map((v) => v.label).join(", ") || "not verified"
        }`;
  const text =
    latest === null
      ? `No verified shelf photo yet${why}`
      : `${photos.length} verified shelf ${photos.length === 1 ? "photo" : "photos"} · latest ${formatDateTime(latest.at)} by ${latest.byName}${latest.simulated ? " (simulated field activity)" : ""}`;
  return { verified: photos.length, latest, text };
}

export function proofRecordView(w: ProofRecordSlice, id: Id, sessionPersonId: Id, asOf: string): ProofRecordView | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p)) return null;
  const ta = p.tradeActivity;
  const type = w.activityTypes.find((t) => t.id === ta.activityTypeId);
  const typeProof = type?.proofRule ?? "document";
  const gate = activityProofGate(p, w, asOf);
  const anomalies = activityLineAnomalies(p, w.promotionLines, w);
  const own = w.promotionLines.filter((l) => l.promotionId === p.id && l.tradeLine !== undefined);
  const no = (lid: string) => Number(lid.slice(lid.lastIndexOf("-L") + 2)) || 0;
  const lines = [...own]
    .sort((a, b) => no(a.id) - no(b.id))
    .map((l): ProofLineView => {
      const tl = l.tradeLine as NonNullable<typeof l.tradeLine>;
      const m = w.mechanics.find((x) => x.id === l.mechanicId);
      const evidence = m?.claimRule.evidence ?? "document";
      const rule = lineProofRule(typeProof, evidence, tl.lineType, l.storeId !== null);
      const store = l.storeId === null ? undefined : w.stores.find((s) => s.id === l.storeId);
      const sku = l.skuId === null ? undefined : w.skus.find((s) => s.id === l.skuId);
      return {
        lineId: l.id, item: store?.name ?? sku?.name ?? tl.description ?? l.note ?? l.id, mechanic: m?.shortName ?? l.mechanicId, lineType: ACTIVITY_LABELS.lineType[tl.lineType], rule, ruleLabel: RULE_LABEL[rule],
        refRequired: proofRefRequired(rule, typeProof), cap: lineClaimCap(tl.amountInclTax, evidence, ta.isSellOut), amountInclTax: tl.amountInclTax, ratePct: tl.taxRatePct, claim: tl.claim,
        proofStatus: ACTIVITY_LABELS.proofStatus[tl.claim.proofStatus ?? "none"], issues: gate.lines.find((g) => g.activityLineId === l.id)?.issues ?? [],
        anomalies: anomalies.filter((a) => a.activityLineId === l.id).map((a) => a.message),
        shelf: rule === "photo" && l.storeId !== null ? shelfProof(w, p, l.storeId) : null
      };
    });
  const photoLines = lines.filter((l) => l.shelf !== null);
  const arms = armsOf(p)
    .filter((a) => INITIATOR_ARMS.includes(a))
    .map((code): ArmTask => ({
      code, label: stageLabel(w, code), acting: actingAtStage(p, code, w, sessionPersonId),
      recheck: code === "ACT.FIN_PROOF" || code === "ACT.FIN_MD" ? reworkRecheck(w as ReworkWorld, p, code, exceptionPolicy(w)) : null
    }));
  const atExecution = PROOF_STAGES.includes(ta.stageCode);
  return {
    activity: p,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    principalName: w.principals.find((r) => r.id === p.principalId)?.name ?? p.principalId,
    stageLabel: stageLabel(w, ta.stageCode),
    spine: spineOf(p, w),
    atExecution,
    via: ta.deduction.claimSource,
    viaNote:
      ta.deduction.claimSource === "deduction"
        ? `Claimed through deduction ${ta.deduction.deductionId ?? ""}: the line claims come from the deduction's matched lines (decision 28), not from execution.`
        : "Claimed through execution: you write the line claims and attach proof here.",
    due: atExecution ? proofDue(p, w, asOf) : null,
    typeProof: `${type?.name ?? ta.activityTypeName}: ${RULE_LABEL[typeProof].toLowerCase()}`,
    lines,
    shelfCoverage: photoLines.length === 0 ? null : { proven: photoLines.filter((l) => (l.shelf?.verified ?? 0) > 0).length, of: photoLines.length },
    gate,
    acting: atExecution ? actingAs(p, w, sessionPersonId) : null,
    arms,
    reapprovals: reapprovalSteps(ta.levels, reapprovalFlags(ta.cofundingPct, ta.principalWorkspace)).filter((r) => r.runs),
    financeDecision: ta.finance.financeDecision.length === 0 ? null : ta.finance.financeDecision.map((d) => ACTIVITY_LABELS.financeDecision[d]).join(" + "),
    financeComments: ta.finance.financeComments
  };
}

// ── The line-claim form ──────────────────────────────────────────────────────────────────────────────────────────

export interface LineForm {
  invoiceNo: string;
  contractNo: string;
  gross: string;
  proofRef: string;
}

export const formOf = (c: ActivityLineClaim): LineForm => ({ invoiceNo: c.customerInvoiceNo ?? "", contractNo: c.contractNo ?? "", gross: c.claimAmountGross === null ? "" : String(c.claimAmountGross), proofRef: c.proofRef ?? "" });

/** The edits the form makes (only changed lines), with errors that name the line. */
export function editsFrom(lines: readonly ProofLineView[], forms: Readonly<Record<Id, LineForm>>): { edits: LineClaimEdit[]; errors: string[] } {
  const edits: LineClaimEdit[] = [];
  const errors: string[] = [];
  for (const l of lines) {
    const f = forms[l.lineId];
    if (f === undefined) continue;
    const before = formOf(l.claim);
    if (f.invoiceNo === before.invoiceNo && f.contractNo === before.contractNo && f.gross === before.gross && f.proofRef === before.proofRef) continue;
    const text = f.gross.replace(/,/g, "").trim();
    const gross = text === "" ? 0 : Number(text);
    if (!Number.isFinite(gross) || gross < 0) {
      errors.push(`${l.item}: the claim is an amount of zero or more.`);
      continue;
    }
    edits.push({ lineId: l.lineId, customerInvoiceNo: f.invoiceNo, contractNo: f.contractNo, claimAmountGross: gross, proofRef: f.proofRef });
  }
  return { edits, errors };
}

/**
 * The return of a proof or master data arm (D85, fix-1 ui-7): only a re-check that ran and passed on this arm lets the
 * initiator return it. A stopped run, or no decision on the arm, keeps it open with the reason said.
 */
export function armReturnGate(
  r: { report: { status: "ran" | "off" | "failed"; summary: string }; decisions: ReadonlyArray<{ arm: string; ready: boolean; issues: string[] }> },
  arm: string,
  label: string
): { ok: true } | { ok: false; issues: string[] } {
  const d = r.decisions.find((x) => x.arm === arm);
  if (r.report.status !== "ran") return { ok: false, issues: [r.report.summary] };
  if (d === undefined) return { ok: false, issues: [`The Exception Queue Worker gave no decision on the ${label}: it stays open.`] };
  return d.ready ? { ok: true } : { ok: false, issues: d.issues };
}
