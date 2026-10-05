// Where an activity stands on the new spine, for the customer's screens (rebase T2.4, design v2 §2.4 ACT.ACCEPT and
// ACT.READY): the spine from PG Stage Map, the stage label, and at readiness the customer's own "confirm ready" (the
// step is held by the customer account and the initiator), as the customer's person.
import { useMemo } from "react";
import { Check } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import type { RoleKey } from "@/domain/types";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { StatusChip } from "@/ui/StatusChip";
import { actingAs, activityOf, spineOf, stageLabel } from "./activity.logic";
import { ActingAsNote, ActivitySpine } from "./ActivityParts";
import { SavedNote } from "./SavedNote";
import { useWrite } from "./useWrite";

export function SpineNote({ promotionId, role }: { promotionId: string; role: RoleKey }) {
  const slice = useWorldSlice(["promotions", "people", "stageMap"] as const);
  const write = useWrite((s, by: string) => s.tradeActivities.confirmReady(promotionId, { byPersonId: by }));
  const v = useMemo(() => {
    const w = slice.data;
    const p = activityOf(w?.promotions.find((x) => x.id === promotionId));
    if (w === undefined || p === null) return null;
    const ready = p.tradeActivity.stageCode === "ACT.READY" && p.tradeActivity.activityStatus !== "on_hold_by_customer";
    return { spine: spineOf(p, w), stage: stageLabel(w, p.tradeActivity.stageCode), acting: ready ? actingAs(p, w, ROLE_PERSON[role]) : null };
  }, [slice.data, promotionId, role]);
  if (v === null) return null;
  return (
    <section aria-label="On the activity spine" className="space-y-3 rounded-panel border border-border p-4">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">On the activity spine</span>
        <StatusChip tone="primary">{v.stage}</StatusChip>
      </p>
      <ActivitySpine steps={v.spine} />
      {v.acting !== null && (
        <div className="space-y-2 border-t border-border pt-3">
          <ActingAsNote acting={v.acting} />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Check aria-hidden />} loading={write.pending} onClick={() => v.acting !== null && void write.run(v.acting.personId).catch(() => undefined)}>
              Confirm ready: on to execution
            </Button>
            <SavedNote saved={write.saved} error={write.error} />
          </div>
        </div>
      )}
    </section>
  );
}
