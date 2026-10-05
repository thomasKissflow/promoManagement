import { CONFIG_LABELS, type ActivityType } from "@/domain/types";
import { StatusChip } from "@/ui/StatusChip";
import type { HubSlice } from "../config.logic";
import { CrudPanel } from "./CrudPanel";

const L = CONFIG_LABELS;

/** Activity types (design v2 §3.7): class › type with its posting class, proof rule and optional steps. */
export function ActivityTypesTab({ w, asOf }: { w: HubSlice; asOf: string }) {
  const rows = [...w.activityTypes].sort((a, b) => a.activityClass.localeCompare(b.activityClass) || a.code.localeCompare(b.code));
  return (
    <CrudPanel
      collection="activityTypes"
      w={w}
      asOf={asOf}
      title="Activity types"
      noun="activity type"
      rows={rows}
      nameOf={(t: ActivityType) => t.name}
      retired={(t: ActivityType) => t.status === "retired"}
      columns={[
        { key: "code", header: "Code", cell: (t) => <span className="font-mono text-xs">{t.code}</span> },
        { key: "name", header: "Type", cell: (t) => <span className="font-medium">{t.name}</span> },
        { key: "class", header: "Class", hideOnMobile: true, cell: (t) => L.activityClass[t.activityClass] },
        { key: "posting", header: "Posting class", cell: (t) => <StatusChip>{L.postingClass[t.postingClass]}</StatusChip> },
        { key: "proof", header: "Proof", hideOnMobile: true, cell: (t) => L.proofRule[t.proofRule] },
        { key: "steps", header: "Optional steps", hideOnMobile: true, cell: (t) => <span className="text-sm text-muted">{t.optionalSteps.length === 0 ? "None" : t.optionalSteps.map((s) => L.optionalStep[s]).join(", ")}</span> }
      ]}
      empty={{ title: "No activity types", body: "Add the types your activities are raised under, each with its posting class." }}
      footnote="The posting class decides the posting rules; the proof rule what the evidence gate expects. Loyalty, agreement and returns types ship retired: agreements handle them."
    />
  );
}
