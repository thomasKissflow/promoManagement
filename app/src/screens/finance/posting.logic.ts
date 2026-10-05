// Commercial Finance's posting approval and ERP monitor (rebase T3.4, design v2 §2.4 ACT.POST_APPR / ACT.ERP, §3.5,
// §5 Commercial Finance, §6 ErpAdapter; D29, D54, D67). Posting approval: the activities whose round is parked, the four
// documents with the credit note's per-line tax, the debit note or fund draw the recovery rule chose, the zero documents
// said out loud, the simulated ERP numbers and the idempotency key; Approve (a person only) posts, Send back reverses
// the parked set first. The ERP monitor: every posting set by park status, what waits on the ERP references, and when
// they come back. Every ERP number is simulated and says so.
import { isTradeActivity } from "@/domain/engines";
import { ACTIVITY_LABELS, CONFIG_LABELS, type ActivityStageCode, type Id, type ParkStatus, type PostingSetFields, type Settlement, type TradeActivity, type World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { actingAs, spineOf, stageLabel, type ActingAs, type SpineStep } from "../shared/activity.logic";
import { parkLabel, POSTING_DOC_KEYS, postingSetsOf, roundLabel, setDocuments, SIMULATED_ERP, omittedDocuments, type DocumentView } from "../shared/postingDocs.logic";

export const POSTING_KEYS = [...POSTING_DOC_KEYS, "people", "stageMap", "activity"] as const;
export type PostingSlice = Pick<World, (typeof POSTING_KEYS)[number]>;

type PostedSet = Settlement & { postingSet: PostingSetFields };

const nameOf = (w: Pick<World, "people">, id: Id | null) => (id === null ? null : (w.people.find((x) => x.id === id)?.name ?? id));
const partnerOf = (w: PostingSlice, p: TradeActivity) => w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId;
const principalOf = (w: PostingSlice, p: TradeActivity) => w.principals.find((r) => r.id === p.principalId)?.name ?? p.principalId;

/** The set the activity's finance fields point at (the round in flight). */
export function currentSet(w: Pick<World, "settlements">, p: TradeActivity): PostedSet | null {
  const s = w.settlements.find((x) => x.id === p.tradeActivity.finance.postingSetId && x.postingSet !== undefined);
  return (s as PostedSet | undefined) ?? null;
}

export interface PostingQueueItem {
  id: Id;
  name: string;
  partnerName: string;
  gross: number;
  round: string;
  documents: number;
  parkedAt: string | null;
}

export interface SetView {
  setId: Id;
  round: string;
  status: ParkStatus;
  statusLabel: string;
  gross: number;
  base: number;
  tax: number;
  docs: DocumentView[];
  omitted: string | null;
  fundCheck: string;
  method: string;
  idempotencyKey: string;
  erpNumbers: string | null;
  parkedAt: string | null;
  postedAt: string | null;
  postedBy: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  preRebase: boolean;
}

export function setView(w: PostingSlice, s: PostedSet): SetView {
  const ps = s.postingSet;
  const docs = setDocuments(w, s);
  return {
    setId: s.id, round: roundLabel(ps), status: ps.parkStatus, statusLabel: parkLabel(ps.parkStatus), gross: ps.totalGross, base: ps.totalBase, tax: ps.totalTax, docs, omitted: omittedDocuments(docs.map((d) => d.kind)),
    fundCheck: CONFIG_LABELS.fundCheck[ps.fundCheck], method: ps.recoveryMethod === null ? "No recovery" : CONFIG_LABELS.recoveryMethod[ps.recoveryMethod], idempotencyKey: ps.idempotencyKey,
    erpNumbers: ps.erpDocNumbers, parkedAt: ps.parkedAt, postedAt: ps.postedAt, postedBy: nameOf(w, ps.postedById), reversedAt: ps.reversedAt, reversalReason: ps.reversalReason, preRebase: ps.preRebase
  };
}

export interface PostingSelection {
  activity: TradeActivity;
  partnerName: string;
  principalName: string;
  stage: ActivityStageCode;
  stageLabel: string;
  atApproval: boolean;
  spine: SpineStep[];
  set: SetView | null;
  /** Every round of the activity, oldest first (pre-rebase rounds labelled). */
  rounds: SetView[];
  acting: ActingAs | null;
  /** The finance decision that sent it here, in words. */
  financeDecision: string | null;
  sendBackTo: string;
  /** Plain words on what Approve does next. */
  next: string;
}

export interface PostingView {
  queue: PostingQueueItem[];
  selectedId: Id | null;
  selected: PostingSelection | null;
  stats: { waiting: number; value: number; documents: number; awaitingErp: number; postedToday: number };
}

/** Posting approval: the parked rounds (oldest first), and the activity open at /finance/posting/:id. */
export function postingView(w: PostingSlice, id: Id | undefined, sessionPersonId: Id, asOf: string): PostingView {
  const acts = w.promotions.filter(isTradeActivity);
  const waiting = acts.filter((p) => p.tradeActivity.stageCode === "ACT.POST_APPR");
  const queue = waiting
    .map((p): PostingQueueItem => {
      const s = currentSet(w, p);
      return { id: p.id, name: p.name, partnerName: partnerOf(w, p), gross: s?.postingSet.totalGross ?? 0, round: s === null ? "No set parked" : roundLabel(s.postingSet), documents: s?.postingSet.lines.length ?? 0, parkedAt: s?.postingSet.parkedAt ?? null };
    })
    .sort((a, b) => (a.parkedAt ?? "").localeCompare(b.parkedAt ?? "") || a.id.localeCompare(b.id));
  const selectedId = id ?? queue[0]?.id ?? null;
  const p = acts.find((x) => x.id === selectedId);
  let selected: PostingSelection | null = null;
  if (p !== undefined) {
    const ta = p.tradeActivity;
    const s = currentSet(w, p);
    const at = ta.stageCode === "ACT.POST_APPR";
    selected = {
      activity: p, partnerName: partnerOf(w, p), principalName: principalOf(w, p), stage: ta.stageCode, stageLabel: stageLabel(w, ta.stageCode), atApproval: at, spine: spineOf(p, w),
      set: s === null ? null : setView(w, s),
      rounds: postingSetsOf(w, p.id).map((x) => setView(w, x)),
      acting: at ? actingAs(p, w, sessionPersonId) : null,
      financeDecision: ta.finance.financeDecision.length === 0 ? null : ta.finance.financeDecision.map((d) => ACTIVITY_LABELS.financeDecision[d]).join(" + "),
      sendBackTo: stageLabel(w, "ACT.FIN"),
      next: `Approve posts the documents to the ${SIMULATED_ERP}; ERP posting completes when the references return.`
    };
  }
  const day = asOf.slice(0, 10);
  return {
    queue,
    selectedId,
    selected,
    stats: {
      waiting: queue.length,
      value: queue.reduce((a, q) => a + q.gross, 0),
      documents: queue.reduce((a, q) => a + q.documents, 0),
      awaitingErp: acts.filter((x) => x.tradeActivity.stageCode === "ACT.ERP").length,
      postedToday: w.settlements.filter((x) => x.postingSet?.parkStatus === "posted" && (x.postingSet.postedAt ?? "").slice(0, 10) === day).length
    }
  };
}

// ── The ERP monitor ──────────────────────────────────────────────────────────────────────────────────────────────

export interface ErpRow {
  setId: Id;
  activityId: Id;
  activityName: string;
  round: string;
  status: ParkStatus;
  statusLabel: string;
  gross: number;
  documents: number;
  erpNumbers: string | null;
  idempotencyKey: string;
  /** The latest moment on the set (parked, posted or reversed). */
  at: string | null;
  note: string | null;
  preRebase: boolean;
}

export interface AwaitingErp {
  activityId: Id;
  activityName: string;
  setId: Id | null;
  erpNumbers: string | null;
  postedAt: string | null;
  postedBy: string | null;
}

export interface ErpMonitorView {
  awaiting: AwaitingErp[];
  rows: ErpRow[];
  counts: Record<"parked" | "posted" | "reversed", { sets: number; value: number }>;
  /** When the references come back, from policy erp.postingDelay. */
  delay: string;
}

/** erp.postingDelay in words. */
export function erpDelayText(policySettings: World["policySettings"]): string {
  const v = policySettings.find((x) => x.key === "erp.postingDelay")?.value;
  return v === "immediate"
    ? `${SIMULATED_ERP}: the references come back at once when posting is approved.`
    : `${SIMULATED_ERP}: the references come back on the next catch-up, when the Settler's watch completes ERP posting; Commercial Finance can complete it here.`;
}

/** Every posting set by park status, newest first, and the activities waiting on the ERP references. */
export function erpMonitorView(w: PostingSlice): ErpMonitorView {
  const sets = w.settlements.filter((s): s is PostedSet => s.postingSet !== undefined);
  const name = (id: Id) => w.promotions.find((p) => p.id === id)?.name ?? id;
  const rows = sets
    .map((s): ErpRow => {
      const ps = s.postingSet;
      return {
        setId: s.id, activityId: ps.activityId, activityName: name(ps.activityId), round: roundLabel(ps), status: ps.parkStatus, statusLabel: parkLabel(ps.parkStatus), gross: ps.totalGross, documents: ps.lines.length,
        erpNumbers: ps.erpDocNumbers, idempotencyKey: ps.idempotencyKey, at: ps.reversedAt ?? ps.postedAt ?? ps.parkedAt, note: ps.parkStatus === "reversed" ? ps.reversalReason : ps.preRebase ? "Pre-rebase round" : null, preRebase: ps.preRebase
      };
    })
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "") || b.setId.localeCompare(a.setId));
  const count = (st: ParkStatus) => ({ sets: rows.filter((r) => r.status === st).length, value: rows.filter((r) => r.status === st).reduce((a, r) => a + r.gross, 0) });
  const awaiting = w.promotions
    .filter(isTradeActivity)
    .filter((p) => p.tradeActivity.stageCode === "ACT.ERP")
    .map((p): AwaitingErp => {
      const s = currentSet(w, p);
      return { activityId: p.id, activityName: p.name, setId: s?.id ?? null, erpNumbers: s?.postingSet.erpDocNumbers ?? null, postedAt: s?.postingSet.postedAt ?? null, postedBy: nameOf(w, s?.postingSet.postedById ?? null) };
    });
  return { awaiting, rows, counts: { parked: count("parked"), posted: count("posted"), reversed: count("reversed") }, delay: erpDelayText(w.policySettings) };
}

/** "3 posted · AED 1.2M" for the monitor's strip. */
export const countText = (c: { sets: number; value: number }): string => `${c.sets} ${c.sets === 1 ? "set" : "sets"} · ${formatAed(c.value, { compact: true })}`;
