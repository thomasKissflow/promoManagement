// The Approver's proof disputes (rebase T3.4, design v2 §2.4 ACT.P_DISPUTE_L3 / ACT.P_DISPUTE_EXTRA; D59): principal
// disputes routed to level 3 (the dispute approver of record, else the directory's level 3 for the scope) and the extra
// approval at level 4 that some routes add. Each review writes the response the principal decides again on. In this
// one-account demo the presenter holds every approver slot (D30), and the screen says whom it acts as.
import { ROLE_PERSON } from "@/app/identity";
import { useDataSourceLabel } from "@/services/hooks";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { ProofDisputeList } from "../shared/ProofDisputes";
import { ScreenHeader } from "../shared/ScreenHeader";

const ME = ROLE_PERSON.approver;
const LEVEL_3 = ["ACT.P_DISPUTE_L3"] as const;
const EXTRA = ["ACT.P_DISPUTE_EXTRA"] as const;

export default function ProofDisputes() {
  const dataSource = useDataSourceLabel();
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Principal disputes routed to an approver"
        meta="A principal disputed the proof after posting; the dispute route sent it to level 3, or adds an extra approval at level 4. Your response goes back to the principal."
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            <RulesChip label="Routed by PG Dispute Route" />
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel title="Level 3 review">
          <ProofDisputeList stages={LEVEL_3} personId={ME} empty="No principal dispute waits at level 3." />
        </Panel>
        <Panel title="Extra approval (level 4)">
          <ProofDisputeList stages={EXTRA} personId={ME} empty="No dispute waits on an extra approval." />
        </Panel>
      </div>
    </div>
  );
}
