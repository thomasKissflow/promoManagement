// The activity on the new spine inside Promotion 360 (rebase T2.4): the spine from PG Stage Map, who holds the step,
// the route of record, and the status moves after approval: the customer hold and its resume (Activity_Status, design
// §2.4 ACT.HOLD), and readiness confirmed (ACT.READY). Each move is one services write, as the step's holder (D30).
import { useId, useMemo, useState } from "react";
import { Pause, Play, Check } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { useSession } from "@/app/session";
import { stageAssignees } from "@/domain/engines";
import type { RoleKey } from "@/domain/types";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { ACTIVITY_VIEW_KEYS, actingAs, activityOf, activityRoute, spineOf, stageLabel } from "../shared/activity.logic";
import { ActingAsNote, ActivitySpine, RouteList } from "../shared/ActivityParts";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";

/** The roles whose people hold the post-approval steps (initiator and level 1 of record), and Admin. */
const INTERNAL: readonly RoleKey[] = ["trade", "approver", "admin"];

/** Hold, resume or confirm readiness, as the person who holds the step. */
function StatusMoves({ id, role }: { id: string; role: RoleKey }) {
  const slice = useWorldSlice(ACTIVITY_VIEW_KEYS);
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const write = useWrite((s, i: { move: "hold" | "resume" | "ready"; by: string; reason?: string }) =>
    i.move === "hold" ? s.tradeActivities.hold(id, { byPersonId: i.by, reason: i.reason ?? "" }) : i.move === "resume" ? s.tradeActivities.resume(id, { byPersonId: i.by }) : s.tradeActivities.confirmReady(id, { byPersonId: i.by })
  );
  const p = activityOf(slice.data?.promotions.find((x) => x.id === id));
  if (slice.data === undefined || p === null || !INTERNAL.includes(role)) return null;
  const ta = p.tradeActivity;
  const code = ta.stageCode;
  const acting = actingAs(p, slice.data, ROLE_PERSON[role]);
  const canHold = (code === "ACT.APPROVED" || code === "ACT.ACCEPT" || code === "ACT.READY") && ta.activityStatus !== "on_hold_by_customer";
  const canResume = ta.activityStatus === "on_hold_by_customer";
  const canReady = code === "ACT.READY" && ta.activityStatus !== "on_hold_by_customer";
  if (acting === null || (!canHold && !canResume && !canReady)) return null;
  return (
    <section aria-label="Status moves" className="space-y-3 border-t border-border pt-3 text-sm">
      {ta.activityStatus === "on_hold_by_customer" && (
        <p className="rounded-panel border border-attention/50 bg-attention-soft px-3 py-2">
          <span className="font-medium">On hold by the customer.</span> {ta.holdReason}
        </p>
      )}
      <ActingAsNote acting={acting} />
      {canHold && (
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor={reasonId} className="block min-w-48 flex-1 space-y-1">
            <span className="block text-xs text-muted">Why the customer holds it</span>
            <input id={reasonId} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Planogram reset in January" className="h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm" />
          </label>
          <Button icon={<Pause aria-hidden />} disabled={reason.trim() === ""} loading={write.pending} onClick={() => void write.run({ move: "hold", by: acting.personId, reason: reason.trim() }).then(() => setReason("")).catch(() => undefined)}>
            Put on customer hold
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canResume && (
          <Button variant="primary" icon={<Play aria-hidden />} loading={write.pending} onClick={() => void write.run({ move: "resume", by: acting.personId }).catch(() => undefined)}>
            Resume{code === "ACT.HOLD" ? ": on to execution" : ""}
          </Button>
        )}
        {canReady && (
          <Button variant="primary" icon={<Check aria-hidden />} loading={write.pending} onClick={() => void write.run({ move: "ready", by: acting.personId }).catch(() => undefined)}>
            Confirm ready: on to execution
          </Button>
        )}
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </section>
  );
}

/** The spine, the step's holder and the route of record (null for a record from before the rebase). */
export function ActivityStatus({ id }: { id: string }) {
  const slice = useWorldSlice(ACTIVITY_VIEW_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    const w = slice.data;
    const p = activityOf(w?.promotions.find((x) => x.id === id));
    if (w === undefined || p === null) return null;
    return { p, spine: spineOf(p, w), route: activityRoute(p, w, asOf), stage: stageLabel(w, p.tradeActivity.stageCode), holder: stageAssignees(p, w) };
  }, [slice.data, id, asOf]);
  if (view === null) return null;
  const names = slice.data?.people.filter((x) => view.holder.personIds.includes(x.id)).map((x) => x.name) ?? [];
  return (
    <Panel title="On the activity spine" actions={<RulesChip label="Stage map" />}>
      <div className="space-y-4">
        <ActivitySpine steps={view.spine} />
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <StatusChip tone="primary">{view.stage}</StatusChip>
          <span className="text-muted">
            {names.length > 0 ? `With ${names.join(", ")} · ${view.holder.label.toLowerCase()}` : "No open step"}
          </span>
        </p>
        <RouteList route={view.route} />
        <StatusMoves id={id} role={role} />
      </div>
    </Panel>
  );
}
