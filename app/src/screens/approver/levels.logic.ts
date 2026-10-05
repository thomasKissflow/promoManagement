// Decisions on the new spine (rebase T2.4, design v2 §5 Approver row, Act 7): a queue by approval level with SLA
// ageing, overdue badges and re-approval markers, and for the activity open its level, the approver of record this
// session acts as (D30), the routing re-verification the services run at approval (verifyApproval), the send-back
// targets the graph offers, the level-1 co-author editor and the brief. Every figure is the engines'; the brief's text
// is the illustrative one written by code from those facts (F4), the same as before the rebase.
import { activityNotices, isTradeActivity, levelOfStage, sendBackTargets, verifyApproval, type ApprovalCheck } from "@/domain/engines";
import { AGENTS, APPROVAL_LEVELS, type ActivityStageCode, type ApprovalLevel, type Id, type NotificationLogEntry, type PromotionLine, type TradeActivity } from "@/domain/types";
import { formatAed, formatDateTime } from "@/lib/format";
import type { ActivityPatch, LineInput } from "@/services/contracts";
import { actingAs, activityRoute, levelQueue, levelTitle, reapprovalOf, slaView, spineOf, stageLabel, type ActingAs, type ActivityRouteView, type LevelGroup, type SlaView, type SpineStep } from "../shared/activity.logic";
import { approvalFacts, briefForecast, type ApprovalFacts, type ApprovalSlice, type BriefForecast } from "../shared/approval.logic";
import { parseAmount } from "../trade/builderForms.logic";
import { shortSkuName } from "../trade/reviews.logic";
import { illustrativeBrief, type BriefSection } from "./decisions.logic";

export interface CoauthorLine {
  id: Id;
  mechanicId: Id;
  skuId: Id | null;
  storeId: Id | null;
  note: string | null;
  item: string;
  mechanic: string;
  plannedQty: number;
  unitRate: number;
  targetQty: number | null;
  plannedSpend: number;
  /** Free goods are valued at unit cost: the rate is not edited. */
  rateLocked: boolean;
  /** A store-level display line carries a sell-out target. */
  targeted: boolean;
}

export interface LevelSelection {
  activity: TradeActivity;
  facts: ApprovalFacts;
  forecast: BriefForecast | null;
  brief: BriefSection[];
  route: ActivityRouteView;
  spine: SpineStep[];
  /** The current stage's label from the stage map. */
  stage: string;
  /** The level the activity waits at; null when it is not at a level (it is shown read-only). */
  level: { level: ApprovalLevel; overdue: boolean; title: string; stageLabel: string; reason: string; approverNames: string[]; escalationNames: string[] } | null;
  sla: SlaView | null;
  reapproval: string | null;
  /** The people who may decide this step (level approvers, plus the escalation on the overdue twin). */
  deciders: Array<{ id: Id; name: string; escalation: boolean }>;
  acting: ActingAs | null;
  /** The services' own check for the acting person: routing re-verified, approver of record, segregation of duties. */
  check: ApprovalCheck | null;
  sendBack: Array<{ code: ActivityStageCode; label: string }>;
  /** Level 1 edits header and lines as co-author (design §2.4). */
  coauthor: boolean;
  lines: CoauthorLine[];
  /** What level 1 changed after submit, from the activity log. */
  changes: Array<{ at: string; by: string; summary: string; note: string | null }>;
  /** Why there is no decision here, in plain words; null when the activity waits at a level. */
  notAtLevel: string | null;
  /** Levels after this one that run before the last internal level (the presenter's labelled fast-forward). */
  fastForward: ApprovalLevel[];
  /** When the routing record does not hold: the "routing tampered" notices to Admin (the refused approval cannot write them). */
  tamperNotices: Array<Omit<NotificationLogEntry, "id">>;
}

export interface LevelDecisionsView {
  groups: LevelGroup[];
  selectedId: Id | null;
  selected: LevelSelection | null;
  stats: { waiting: number; value: number; overdue: number; escalated: number; reapprovals: number };
}

const nameOf = (w: ApprovalSlice, id: Id) => w.people.find((x) => x.id === id)?.name ?? id;

function coauthorLines(w: ApprovalSlice, p: TradeActivity): CoauthorLine[] {
  const no = (id: string) => Number(id.slice(id.lastIndexOf("-L") + 2)) || 0;
  return w.promotionLines
    .filter((l) => l.promotionId === p.id)
    .sort((a, b) => no(a.id) - no(b.id))
    .map((l: PromotionLine) => {
      const m = w.mechanics.find((x) => x.id === l.mechanicId);
      const store = l.storeId === null ? undefined : w.stores.find((s) => s.id === l.storeId);
      const item = store !== undefined ? store.name : l.skuId !== null ? shortSkuName(w, l.skuId) : (l.note ?? "Partner-wide");
      return {
        id: l.id, mechanicId: l.mechanicId, skuId: l.skuId, storeId: l.storeId, note: l.note, item, mechanic: m?.shortName ?? l.mechanicId, plannedQty: l.plannedQty, unitRate: l.unitRate, targetQty: l.targetQty, plannedSpend: l.plannedSpend,
        rateLocked: m?.claimRule.formula === "free_units_x_unit_cost", targeted: m?.claimRule.formula === "fee_x_store_weeks" && l.storeId !== null
      };
    });
}

/** The queue by level, and the activity open beside it (the one in the URL, else the first waiting). */
export function levelDecisionsView(w: ApprovalSlice, id: Id | undefined, sessionPersonId: Id, asOf: string, prefer?: Id | null): LevelDecisionsView {
  const groups = levelQueue(w, asOf);
  const all = groups.flatMap((g) => g.items);
  const selectedId = id ?? all[0]?.id ?? null;
  const p = selectedId === null ? undefined : w.promotions.find((x) => x.id === selectedId);
  const facts = p === undefined ? null : approvalFacts(w, p.id, asOf);
  let selected: LevelSelection | null = null;
  if (p !== undefined && isTradeActivity(p) && facts !== null) {
    const ta = p.tradeActivity;
    const lv = levelOfStage(ta.stageCode);
    const slot = lv === null ? undefined : ta.levels[lv.level - 1];
    const deciders = slot === undefined ? [] : [...slot.approverIds.map((x) => ({ id: x, name: nameOf(w, x), escalation: false })), ...(lv?.overdue === true ? slot.escalationIds.filter((x) => !slot.approverIds.includes(x)).map((x) => ({ id: x, name: nameOf(w, x), escalation: true })) : [])];
    const acting = lv === null ? null : actingAs(p, w, sessionPersonId, prefer ?? null);
    const forecast = briefForecast(w, p.id, asOf);
    const lastLevel = Math.max(0, ...APPROVAL_LEVELS.filter((l) => ta.levels[l - 1].approverIds.length > 0));
    const fastForward = lv === null || lv.level < 2 ? [] : APPROVAL_LEVELS.filter((l) => l >= lv.level && l < lastLevel && ta.levels[l - 1].approverIds.length > 0);
    const submitted = p.submittedAt ?? "";
    const check = acting === null || lv === null ? null : verifyApproval(p, w, acting.personId);
    selected = {
      activity: p,
      facts,
      forecast,
      brief: illustrativeBrief(facts, forecast),
      route: activityRoute(p, w, asOf),
      spine: spineOf(p, w),
      stage: stageLabel(w, ta.stageCode),
      level:
        lv === null || slot === undefined
          ? null
          : {
              level: lv.level, overdue: lv.overdue, title: levelTitle(w, lv.level), stageLabel: stageLabel(w, ta.stageCode), reason: ta.routing?.levelNotes[lv.level - 1] ?? "",
              approverNames: slot.approverIds.map((x) => nameOf(w, x)), escalationNames: slot.escalationIds.map((x) => nameOf(w, x))
            },
      sla: slaView(p, w, asOf),
      reapproval: reapprovalOf(p),
      deciders,
      acting,
      check,
      sendBack: lv === null ? [] : sendBackTargets(p, ta.stageCode).map((code) => ({ code, label: stageLabel(w, code) })),
      coauthor: lv?.level === 1,
      lines: lv?.level === 1 ? coauthorLines(w, p) : [],
      changes: w.activity
        .filter((a) => a.recordRef.kind === "promotion" && a.recordRef.id === p.id && a.action === "activity.updated" && a.at >= submitted)
        .sort((a, b) => a.at.localeCompare(b.at))
        .map((a) => ({ at: a.at, by: a.actor.kind === "human" ? nameOf(w, a.actor.personId) : AGENTS[a.actor.agent].name, summary: a.summary, note: a.note })),
      notAtLevel: lv !== null ? null : `${p.name} is at ${stageLabel(w, ta.stageCode)}: there is no level decision to make here.`,
      fastForward,
      tamperNotices: check?.anomaly === "routing_tampered" ? activityNotices(w, "routing_tampered", p, { at: asOf, level: lv?.level ?? null, reason: check.verification.issues.join(" "), amountText: formatAed(p.plannedSpend) }) : []
    };
  }
  return {
    groups,
    selectedId,
    selected,
    stats: {
      waiting: all.length,
      value: all.reduce((a, i) => a + i.amount, 0),
      overdue: all.filter((i) => i.sla?.overdue === true && !i.overdue).length,
      escalated: all.filter((i) => i.overdue).length,
      reapprovals: all.filter((i) => i.reapproval !== null).length
    }
  };
}

export type CoauthorEdits = Record<Id, { qty?: string; rate?: string; target?: string }>;

/**
 * The co-author's edit as one tradeActivities.update: every line rebuilt from its fields with the edits applied, and
 * co-funding when it changed. Null with nothing changed; errors name the line.
 */
export function coauthorPatch(lines: readonly CoauthorLine[], edits: CoauthorEdits, cofunding: { now: number | null; typed: string }): { patch: ActivityPatch | null; errors: string[]; delta: number; changed: Id[] } {
  const errors: string[] = [];
  const changed: Id[] = [];
  let delta = 0;
  const inputs: LineInput[] = lines.map((r) => {
    const e = edits[r.id] ?? {};
    const qty = e.qty === undefined ? r.plannedQty : parseAmount(e.qty);
    const rate = e.rate === undefined || r.rateLocked ? r.unitRate : parseAmount(e.rate);
    const target = e.target === undefined ? r.targetQty : e.target.trim() === "" ? null : parseAmount(e.target);
    if (qty === null || qty < 0 || rate === null || rate < 0) errors.push(`${r.item}: quantities and rates are numbers of zero or more.`);
    if (target !== null && (target === undefined || !Number.isInteger(target) || target <= 0)) errors.push(`${r.item}: the target is a whole number of cases above zero.`);
    const q = qty ?? r.plannedQty;
    const t = rate ?? r.unitRate;
    if (q !== r.plannedQty || t !== r.unitRate || target !== r.targetQty) {
      changed.push(r.id);
      delta += q * t - r.plannedSpend;
    }
    return { mechanicId: r.mechanicId, skuId: r.skuId, storeId: r.storeId, plannedQty: q, unitRate: t, targetQty: target ?? null, note: r.note };
  });
  const text = cofunding.typed.trim();
  const pct = text === "" ? null : parseAmount(text);
  if (text !== "" && (pct === null || pct < 0 || pct > 100)) errors.push("Co-funding is a share from 0 to 100%.");
  const patch: ActivityPatch = {};
  if (changed.length > 0) patch.lines = inputs;
  if (pct !== cofunding.now && errors.length === 0) patch.activity = { cofundingPct: pct };
  return { patch: errors.length > 0 || Object.keys(patch).length === 0 ? null : patch, errors, delta, changed };
}

/** "1 line changed · AED 610,000 (no change)". */
export function coauthorSummary(total: number, r: { changed: Id[]; delta: number }): string {
  const sign = r.delta === 0 ? "no change in spend" : `${r.delta > 0 ? "+" : "−"}${formatAed(Math.abs(r.delta))}`;
  return `${r.changed.length} ${r.changed.length === 1 ? "line" : "lines"} changed · ${formatAed(total + r.delta)} (${sign})`;
}

export const changeLine = (c: LevelSelection["changes"][number]): string => `${formatDateTime(c.at)} · ${c.by}: ${c.summary}`;
