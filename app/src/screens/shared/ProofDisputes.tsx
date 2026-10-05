// Principal disputes under review, for the role that holds the step (rebase T3.4, D59): Finance (ACT.P_DISPUTE), the
// initiator (ACT.P_DISPUTE_INIT), the level-3 dispute approver (ACT.P_DISPUTE_L3) and the extra approval at level 4
// (ACT.P_DISPUTE_EXTRA). The reviewer reads the principal's reason and note and writes the response; the activity goes
// back to the principal, or on to the extra approval when the route asks for it.
import { useMemo, useState } from "react";
import { MessageSquareReply } from "lucide-react";
import type { ActivityStageCode } from "@/domain/types";
import { formatDate } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { ActingAsNote } from "./ActivityParts";
import { Loaded } from "./Loaded";
import { proofDisputes, PROOF_DISPUTE_KEYS, type ProofDisputeItem } from "./proofDisputes.logic";
import { SavedNote } from "./SavedNote";
import { useWrite } from "./useWrite";

function DisputeCard({ d, onSettled }: { d: ProofDisputeItem; onSettled: (text: string) => void }) {
  const [response, setResponse] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const write = useWrite((s, i: { by: string; response: string }) => s.tradeActivities.disputeRespond(d.activity.id, { byPersonId: i.by, response: i.response }));
  return (
    <li className="space-y-3 px-4 py-3 text-sm" aria-label={`Principal dispute: ${d.activity.name}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{d.activity.name}</span>
        <span className="font-mono text-xs text-muted">{d.activity.id}</span>
        <StatusChip tone="attention">{d.stageLabel}</StatusChip>
        {d.extra && <StatusChip>Extra approval on this route</StatusChip>}
      </div>
      <p className="text-muted">
        {d.principalName} disputed the proof{d.disputedBy !== null ? ` (${d.disputedBy}` : ""}
        {d.disputedAt !== null ? `, ${formatDate(d.disputedAt)})` : d.disputedBy !== null ? ")" : ""}: <span className="text-ink">{d.reason}</span> · routed to {d.route}
        {d.dueAt !== null && ` · reply due ${formatDate(d.dueAt)}`}
      </p>
      {d.note !== null && <blockquote className="border-s-2 border-border ps-3 italic">{d.note}</blockquote>}
      <p className="text-xs text-muted">Held by {d.holders}. {d.next}</p>
      {done !== null ? (
        <p className="text-proof">{done}</p>
      ) : d.acting === null ? (
        <p className="text-muted">Nobody holds this review yet.</p>
      ) : (
        <div className="space-y-2">
          <ActingAsNote acting={d.acting} />
          <label className="block space-y-1">
            <span className="font-medium">Response (the principal decides again on it)</span>
            <textarea value={response} onChange={(e) => setResponse(e.target.value)} rows={2} className="w-full rounded-control border border-border bg-bg px-2 py-1.5 text-sm" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              icon={<MessageSquareReply aria-hidden />}
              disabled={response.trim() === ""}
              loading={write.pending}
              onClick={() => {
                const by = d.acting?.personId;
                if (by === undefined) return;
                void write
                  .run({ by, response })
                  .then(() => {
                    const t = `Dispute settled on ${d.activity.name}: ${d.next.replace(/^Then /, "now ").replace(/\.$/, "")}.`;
                    setDone(t);
                    onSettled(t);
                  })
                  .catch(() => undefined);
              }}
            >
              Settle the dispute
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </div>
      )}
    </li>
  );
}

/** The disputes waiting at the given review steps, each with its response form. */
export function ProofDisputeList({ stages, personId, empty, activityId, onSettled }: { stages: readonly ActivityStageCode[]; personId: string; empty: string; activityId?: string; onSettled?: (text: string) => void }) {
  const [notice, setNotice] = useState<string | null>(null);
  const slice = useWorldSlice(PROOF_DISPUTE_KEYS);
  const items = useMemo(() => (slice.data === undefined ? undefined : proofDisputes(slice.data, stages, personId).filter((d) => activityId === undefined || d.activity.id === activityId)), [slice.data, stages, personId, activityId]);
  return (
    <Loaded slice={{ ...slice, data: items }} label="Principal disputes" skeleton={<Skeleton className="h-24 w-full" />}>
      {(xs) => (
        <div className="space-y-3">
          {notice !== null && (
            <p role="status" className="text-sm text-proof">
              {notice}
            </p>
          )}
          {xs.length === 0 ? (
            <p className="text-sm text-muted">{empty}</p>
          ) : (
            <ul className="-mx-4 -mb-4 divide-y divide-border border-t border-border">
              {xs.map((d) => (
                <DisputeCard
                  key={d.activity.id}
                  d={d}
                  onSettled={(t) => {
                    setNotice(t);
                    onSettled?.(t);
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </Loaded>
  );
}
