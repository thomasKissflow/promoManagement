// The change request panel on the activity (rebase Phase 4; design §2.6, §2.5 M1/M2; D119–D121, D125–D126): the
// requests already raised (with where each stands, worked out from the activity), and for a new Revise or Cancel the
// engine's verdict before anything is sent: eligible or the reasons, who may cancel now, the branch it will take, and
// whether it applies at once (M1) or waits for the step holder (M2). Every figure is the engines'.
import {
  actorsOfRecord, applyModeFor, cancelEligibilityOnGraph, changeRequestStatus, reviseEligibility, stageAssignees, type CancelEligibility, type ChangeCheckInput, type ReviseEligibility
} from "@/domain/engines";
import { CHANGE_LABELS, type ChangeRequest, type ChangeRequestStatus, type Id, type TradeActivity, type World } from "@/domain/types";

export const CHANGE_KEYS = [
  "promotions", "promotionLines", "people", "claims", "changeRequests", "approvalRules", "approverDirectory", "delegations", "stageMap", "policySettings", "salesUnits", "legalEntities",
  "activityTypes", "retailPartners", "principals", "brands", "supportEnvelopes"
] as const;
export type ChangeSlice = Pick<World, (typeof CHANGE_KEYS)[number]>;

const nameOf = (w: Pick<World, "people">, id: Id) => w.people.find((p) => p.id === id)?.name ?? id;
const stageLabel = (w: Pick<World, "stageMap">, code: string) => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;

export interface RequestRow {
  request: ChangeRequest;
  typeLabel: string;
  requesterName: string;
  status: ChangeRequestStatus;
  statusLabel: string;
  tone: "neutral" | "primary" | "attention" | "proof" | "critical";
  /** What it asks, in words (the new dates, or the reason). */
  what: string;
  /** M2 waiting: who applies it; null otherwise. */
  waitsFor: string | null;
  /** The session (acting as the step holder) may apply it now. */
  canApply: boolean;
  /** A draft its requester may submit. */
  canSubmit: boolean;
}

const TONE: Record<ChangeRequestStatus, RequestRow["tone"]> = { draft: "neutral", awaiting_apply: "attention", in_approval: "primary", in_reapproval: "primary", done: "proof", reversed: "critical", lapsed: "neutral" };

const fmtDay = (iso: string | null) => (iso === null ? "" : iso.slice(0, 10));

export function requestRows(w: ChangeSlice, p: TradeActivity): RequestRow[] {
  const holders = stageAssignees(p, w).personIds;
  return w.changeRequests
    .filter((r) => r.targetActivityId === p.id)
    .map((r) => {
      const status = changeRequestStatus(r, p, w.changeRequests);
      const what = r.changeType === "cancel" ? (r.reason ?? "") : [r.newStart !== null || r.newEnd !== null ? `Dates ${fmtDay(r.newStart ?? p.start)} to ${fmtDay(r.newEnd ?? p.end)}` : null, r.reasonToRevise].filter((x) => x !== null).join(" · ");
      return {
        request: r, typeLabel: CHANGE_LABELS.changeType[r.changeType], requesterName: nameOf(w, r.requesterId), status, statusLabel: CHANGE_LABELS.status[status], tone: TONE[status], what,
        waitsFor: status === "awaiting_apply" ? holders.map((x) => nameOf(w, x)).join(" or ") || "nobody" : null,
        canApply: status === "awaiting_apply" && holders.length > 0, canSubmit: status === "draft"
      };
    })
    .sort((a, b) => b.request.id.localeCompare(a.request.id));
}

export interface ChangeDraft {
  changeType: "revise" | "cancel";
  requesterId: Id;
  reason: string;
  newStart: string | null;
  newEnd: string | null;
}

export interface ChangePreview {
  eligible: boolean;
  summary: string;
  reasons: string[];
  /** Cancel: who may cancel now, in words (shown before submit, D121). */
  mayCancel: string | null;
  /** M1 (applies now) or M2 (waits for the step holder), in words; null when refused. */
  applyNote: string | null;
  /** The approval steps or the branch it runs. */
  path: string[];
}

function input(w: ChangeSlice, p: TradeActivity, requesterId: Id, asOf: string): ChangeCheckInput {
  return { activity: p, activityLines: w.promotionLines.filter((l) => l.promotionId === p.id), requesterId, asOf, data: w, claims: w.claims, changeRequests: w.changeRequests };
}

/** The engine's verdict on what the form holds now (nothing is sent). */
export function previewChange(w: ChangeSlice, p: TradeActivity, d: ChangeDraft, asOf: string): ChangePreview {
  const holders = stageAssignees(p, w).personIds;
  const mode = applyModeFor(p, d.requesterId, w);
  const applyNote = mode === "m1" ? `Applies now (M1): ${nameOf(w, d.requesterId)} holds the ${stageLabel(w, p.tradeActivity.stageCode)} step.` : `Waits for ${holders.map((x) => nameOf(w, x)).join(" or ") || "nobody"} (M2): they hold the ${stageLabel(w, p.tradeActivity.stageCode)} step; their next action applies it.`;
  if (d.changeType === "cancel") {
    const ok: CancelEligibility = cancelEligibilityOnGraph(input(w, p, d.requesterId, asOf));
    const reasons = d.reason.trim() === "" ? [...ok.reasons, "Say why the activity is cancelled."] : ok.reasons;
    return {
      eligible: ok.eligible && d.reason.trim() !== "", summary: ok.summary, reasons, mayCancel: ok.mayCancelNote, applyNote: ok.eligible ? applyNote : null,
      path: ok.plan === null ? [] : ok.plan.stages.map((s) => (s === "ACT.CXL_L3" && ok.plan?.approver !== null ? `${stageLabel(w, s)}: ${ok.plan?.approver?.note}` : s === "ACT.CXL_FIN" ? `${stageLabel(w, s)}: the finance controller` : stageLabel(w, s)))
    };
  }
  const ok: ReviseEligibility = reviseEligibility({ ...input(w, p, d.requesterId, asOf), request: { newStart: d.newStart, newEnd: d.newEnd, newSubTypeId: null, lineChanges: [], reasonToRevise: d.reason } });
  return { eligible: ok.eligible, summary: ok.summary, reasons: ok.reasons, mayCancel: null, applyNote: ok.eligible ? applyNote : null, path: [...ok.stages.map((s) => stageLabel(w, s)), ...(ok.eligible ? [stageLabel(w, "ACT.APPROVED")] : [])] };
}

/** Who may be chosen as the requester (D30: the presenter raises it as any of them): the actors of record and, during the campaign, the level-2 person. */
export function requesterOptions(w: ChangeSlice, p: TradeActivity, asOf: string): Array<{ id: Id; name: string; why: string }> {
  const during = cancelEligibilityOnGraph(input(w, p, p.ownerId, asOf));
  const ta = p.tradeActivity;
  const why = (id: Id): string => {
    if (id === p.ownerId) return "initiator";
    const lv = ta.levels.find((l) => l.approverIds.includes(id));
    if (lv !== undefined) return `level ${lv.level} of record`;
    if (ta.financeReviewerIds.includes(id)) return "finance reviewer";
    if (ta.postingApproverIds.includes(id)) return "posting approver";
    return "level 2 from the directory";
  };
  const ids = [...new Set([...actorsOfRecord(p), ...during.mayCancelIds])];
  return ids.map((id) => ({ id, name: nameOf(w, id), why: why(id) }));
}

/** The default dates for a revise: a week later, inside the ±change.windowDays window. */
export function shiftedDay(iso: string, days: number): string {
  const d = new Date(Date.parse(iso) + days * 86_400_000 + 4 * 3_600_000);
  return d.toISOString().slice(0, 10);
}
export const dayToIso = (day: string): string => `${day}T00:00:00+04:00`;
