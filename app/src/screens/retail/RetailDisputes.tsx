import { useMemo } from "react";
import { Gavel } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { useSession } from "@/app/session";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { PartnerDisputeList } from "./PartnerDisputeList";
import { partnerDisputes, RETAIL_KEYS } from "./retail.logic";

/** The partner's disputes (the master list of the master-detail page); a dispute opens beside it on a wide screen. */
export default function RetailDisputes() {
  const slice = useWorldSlice(RETAIL_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const list = useMemo(() => (slice.data === undefined ? undefined : partnerDisputes(slice.data, asOf, scopeFor(role, slice.data.people).partnerId ?? "")), [slice.data, asOf, role]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Disputes on your deductions" meta={list === undefined ? "Loading" : `${list.filter((d) => d.awaitingReply).length} awaiting your reply`} />
      <Loaded slice={{ ...slice, data: list }} label="Your disputes" skeleton={<Skeleton className="h-40 w-full" />}>
        {(l) => (l.length === 0 ? <EmptyState icon={<Gavel />} title="No disputes" body="When a deduction is disputed, it appears here with the evidence and a reply deadline." /> : <div className="max-w-3xl"><PartnerDisputeList disputes={l} /></div>)}
      </Loaded>
    </div>
  );
}
