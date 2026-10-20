// The change request panel on the activity (rebase Phase 4, design §2.6): the requests raised on it and where each
// stands, the M2 banner for the step holder (a request waits until the holder applies it), and a Revise or Cancel form
// whose eligibility, who may cancel and the path it takes are shown before anything is sent. One services write each.
import { useId, useMemo, useState } from "react";
import { Ban, CalendarClock, CheckCheck, Send, Undo2 } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { useSession } from "@/app/session";
import type { RoleKey, TradeActivity } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { actingAs, activityOf, DEMO_COLLAPSE_NOTE } from "../shared/activity.logic";
import { ActingAsNote } from "../shared/ActivityParts";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { CHANGE_KEYS, dayToIso, previewChange, requesterOptions, requestRows, shiftedDay, type ChangeDraft, type ChangeSlice, type RequestRow } from "./changeRequests.logic";

const INTERNAL: readonly RoleKey[] = ["trade", "approver", "admin", "finance", "claims", "executive"];
const field = "h-9 w-full rounded-control border border-border bg-bg px-2.5 text-sm";

function RequestList({ rows, p, w, role, onResult }: { rows: RequestRow[]; p: TradeActivity; w: ChangeSlice; role: RoleKey; onResult: (s: string) => void }) {
  const acting = actingAs(p, w, ROLE_PERSON[role]);
  const apply = useWrite((s, id: string) => s.tradeActivities.applyChange(id, { byPersonId: acting?.personId ?? "" }));
  const submit = useWrite((s, r: { id: string; by: string }) => s.tradeActivities.submitChange(r.id, { byPersonId: r.by }));
  if (rows.length === 0) return <p className="text-sm text-muted">No change request on this activity.</p>;
  return (
    <ul aria-label="Change requests" className="space-y-2">
      {rows.map((r) => (
        <li key={r.request.id} aria-label={`${r.typeLabel} ${r.request.id}`} className={cn("rounded-panel border p-3 text-sm", r.status === "awaiting_apply" ? "border-attention/50 bg-attention-soft/40" : "border-border")}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{r.request.id}</span>
            <StatusChip tone={r.request.changeType === "cancel" ? "critical" : "primary"}>{r.typeLabel}</StatusChip>
            <StatusChip tone={r.tone}>{r.statusLabel}</StatusChip>
            {r.request.applyMode !== null && <StatusChip>{r.request.applyMode.toUpperCase()}</StatusChip>}
            <span className="text-xs text-muted">
              by {r.requesterName} · {formatDateTime(r.request.submittedAt ?? r.request.createdAt)}
            </span>
          </div>
          {r.what !== "" && <p className="mt-1.5">{r.what}</p>}
          <p className="mt-1 text-xs text-muted">{r.request.eligibilityResult}</p>
          {r.waitsFor !== null && (
            <div className="mt-2 space-y-2">
              <p className="rounded-control border border-attention/50 bg-bg px-3 py-2 text-xs">
                <span className="font-semibold">M2: waiting for {r.waitsFor}.</span> {r.requesterName} does not hold the activity's step, so the request is recorded and the step holder's next action applies it.
              </p>
              {INTERNAL.includes(role) && acting !== null && (
                <>
                  <ActingAsNote acting={acting} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant={r.request.changeType === "cancel" ? "danger" : "primary"} icon={<CheckCheck aria-hidden />} loading={apply.pending} onClick={() => void apply.run(r.request.id).then((x) => onResult(x.note)).catch(() => undefined)}>
                      Apply {r.typeLabel.toLowerCase()} {r.request.id}
                    </Button>
                    <SavedNote saved={apply.saved} error={apply.error} />
                  </div>
                </>
              )}
            </div>
          )}
          {r.canSubmit && INTERNAL.includes(role) && (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-muted">
                Draft: nothing is applied until {r.requesterName} submits it.{r.request.requesterId !== ROLE_PERSON[role] ? ` Submitting as ${r.requesterName}. ${DEMO_COLLAPSE_NOTE}` : ""}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="primary" icon={<Send aria-hidden />} loading={submit.pending} onClick={() => void submit.run({ id: r.request.id, by: r.request.requesterId }).then((x) => onResult(x.note)).catch(() => undefined)}>
                  Submit {r.typeLabel.toLowerCase()} {r.request.id}
                </Button>
                <SavedNote saved={submit.saved} error={submit.error} />
              </div>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function RaiseForm({ p, w, role, onResult }: { p: TradeActivity; w: ChangeSlice; role: RoleKey; onResult: (s: string) => void }) {
  const asOf = useAsOf();
  const ids = { who: useId(), reason: useId(), start: useId(), end: useId() };
  const options = useMemo(() => requesterOptions(w, p, asOf), [w, p, asOf]);
  const me = ROLE_PERSON[role];
  const [d, setD] = useState<ChangeDraft>(() => ({
    changeType: p.tradeActivity.stageCode === "ACT.APPROVED" ? "revise" : "cancel", requesterId: options.some((o) => o.id === me) ? me : (options[0]?.id ?? me), reason: "",
    newStart: dayToIso(shiftedDay(p.start, 7)), newEnd: dayToIso(shiftedDay(p.end, 7))
  }));
  const preview = useMemo(() => previewChange(w, p, d, asOf), [w, p, d, asOf]);
  const write = useWrite((s, x: ChangeDraft) =>
    s.tradeActivities.raiseChange(
      x.changeType === "cancel"
        ? { changeType: "cancel", activityId: p.id, byPersonId: x.requesterId, reason: x.reason }
        : { changeType: "revise", activityId: p.id, byPersonId: x.requesterId, reasonToRevise: x.reason, newStart: x.newStart, newEnd: x.newEnd }
    )
  );
  const set = (patch: Partial<ChangeDraft>) => setD((x) => ({ ...x, ...patch }));
  return (
    <section aria-label="Raise a change" className="space-y-3 border-t border-border pt-3 text-sm">
      <div role="radiogroup" aria-label="Change type" className="inline-flex rounded-control border border-border p-0.5">
        {(["revise", "cancel"] as const).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={d.changeType === t} onClick={() => set({ changeType: t })} className={cn("inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1 text-sm", d.changeType === t ? "bg-primary text-on-primary" : "text-ink hover:bg-surface")}>
            {t === "revise" ? <CalendarClock className="size-3.5" aria-hidden /> : <Ban className="size-3.5" aria-hidden />}
            {t === "revise" ? "Revise" : "Cancel"}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label htmlFor={ids.who} className="block space-y-1">
          <span className="block text-xs text-muted">Raised by</span>
          <select id={ids.who} value={d.requesterId} onChange={(e) => set({ requesterId: e.target.value })} className={field}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} · {o.why}
              </option>
            ))}
          </select>
        </label>
        {d.changeType === "revise" && (
          <div className="grid grid-cols-2 gap-2">
            <label htmlFor={ids.start} className="block space-y-1">
              <span className="block text-xs text-muted">New start (was {formatDate(p.start)})</span>
              <input id={ids.start} type="date" value={(d.newStart ?? "").slice(0, 10)} onChange={(e) => set({ newStart: e.target.value === "" ? null : dayToIso(e.target.value) })} className={field} />
            </label>
            <label htmlFor={ids.end} className="block space-y-1">
              <span className="block text-xs text-muted">New end (was {formatDate(p.end)})</span>
              <input id={ids.end} type="date" value={(d.newEnd ?? "").slice(0, 10)} onChange={(e) => set({ newEnd: e.target.value === "" ? null : dayToIso(e.target.value) })} className={field} />
            </label>
          </div>
        )}
      </div>
      <label htmlFor={ids.reason} className="block space-y-1">
        <span className="block text-xs text-muted">{d.changeType === "cancel" ? "Why it is cancelled (goes to the approvers and closes the activity)" : "Why it is revised"}</span>
        <textarea id={ids.reason} rows={2} value={d.reason} onChange={(e) => set({ reason: e.target.value })} className="w-full rounded-control border border-border bg-bg px-3 py-2 text-sm" />
      </label>
      <section aria-label="Eligibility" className={cn("space-y-1.5 rounded-panel border px-3 py-2", preview.eligible ? "border-proof/30 bg-proof-soft/40" : "border-border bg-surface")}>
        <p className="flex flex-wrap items-center gap-2">
          <RulesChip label="Checked by rules before submit" />
          <StatusChip tone={preview.eligible ? "proof" : "attention"}>{preview.eligible ? "Eligible" : "Not eligible yet"}</StatusChip>
        </p>
        {preview.mayCancel !== null && (
          <p>
            <span className="font-medium">Who may cancel now:</span> {preview.mayCancel}
          </p>
        )}
        {!preview.eligible && preview.reasons.length > 0 && (
          <ul className="list-disc space-y-0.5 ps-5 text-attention-ink">
            {preview.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {preview.eligible && (
          <>
            <p>{preview.summary.replace(/^Eligible[^:]*: /, "")}</p>
            {preview.path.length > 0 && (
              <p className="text-xs text-muted">
                Path: {preview.path.join(" → ")}
              </p>
            )}
            {preview.applyNote !== null && <p className="text-xs font-medium">{preview.applyNote}</p>}
          </>
        )}
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={d.changeType === "cancel" ? "danger" : "primary"}
          icon={d.changeType === "cancel" ? <Ban aria-hidden /> : <Send aria-hidden />}
          disabled={!preview.eligible}
          loading={write.pending}
          onClick={() => void write.run(d).then((r) => { onResult(r.note); set({ reason: "" }); }).catch(() => undefined)}
        >
          {d.changeType === "cancel" ? "Raise the cancellation" : "Raise the revise"}
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </section>
  );
}

/** Change requests (Phase 4) on the activity's Approvals tab. */
export function ChangeRequests({ id }: { id: string }) {
  const { role } = useSession();
  const slice = useWorldSlice(CHANGE_KEYS);
  const [result, setResult] = useState<string | null>(null);
  const [raising, setRaising] = useState(false);
  const p = activityOf(slice.data?.promotions.find((x) => x.id === id));
  if (slice.data === undefined || p === null || !INTERNAL.includes(role)) return null;
  const w = slice.data;
  const rows = requestRows(w, p);
  const ended = p.tradeActivity.stageCode === "ACT.CANCELLED" || p.tradeActivity.stageCode === "ACT.DONE";
  return (
    <Panel title="Change requests" actions={<RulesChip label="Eligibility by rules" />}>
      <div className="space-y-3">
        <p className="text-xs text-muted">
          A revise is raised at Approved by the initiator or level 1 of record (dates within ±15 days re-approve at the first level of record only); a cancel by an actor of record, during the campaign only the level-2 person. A request applies at once when its raiser holds the step (M1), else it waits for the step holder (M2).
        </p>
        <RequestList rows={rows} p={p} w={w} role={role} onResult={setResult} />
        {result !== null && (
          <section aria-label="Change result" className="rounded-panel border border-proof/25 bg-proof-soft px-3 py-2 text-sm text-proof">
            {result}
          </section>
        )}
        {!ended &&
          (raising ? (
            <RaiseForm p={p} w={w} role={role} onResult={(s) => { setResult(s); setRaising(false); }} />
          ) : (
            <Button size="sm" icon={<Undo2 aria-hidden />} onClick={() => setRaising(true)}>
              Raise a change request
            </Button>
          ))}
      </div>
    </Panel>
  );
}
