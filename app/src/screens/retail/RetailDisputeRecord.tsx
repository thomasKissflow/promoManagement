import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, FileSearch } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { Person } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { disputeView, type DisputeView } from "../shared/disputeView.logic";
import { DISPUTE_REASON_LABEL, DISPUTE_STATUS_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { ProofMark } from "../shared/ProofMark";
import { ScreenHeader } from "../shared/ScreenHeader";
import { Thread } from "../shared/Thread";
import { PartnerDisputeList } from "./PartnerDisputeList";
import { ReplyForm } from "./ReplyForm";
import { partnerDisputes, RETAIL_KEYS, visibleToPartner, type PartnerDispute } from "./retail.logic";

function TheirCase({ v }: { v: DisputeView }) {
  return (
    <div className="space-y-3 text-sm">
      {v.duplicateOf !== null ? (
        <p>
          This line repeats your reference <span className="font-mono text-xs">{v.duplicateOf.retailerRef}</span>, already deducted on <span className="font-mono text-xs">{v.duplicateOf.claimId}</span>
          {v.duplicateOf.settlementId !== null && " and settled"}.
        </p>
      ) : v.gate !== null && v.stores.length > 0 ? (
        <>
          <ProofMark verified={v.gate.verifiedStoreIds.length} total={v.gate.requiredStoreIds.length} blocked={v.gate.blockedStoreIds.length} />
          <ul className="divide-y divide-border rounded-panel border border-border">
            {v.stores.map((s) => (
              <li key={s.storeId} className="space-y-0.5 px-3 py-2">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 font-medium">{s.name}</span>
                  {s.verifiedNow ? <StatusChip tone="proof">Proven</StatusChip> : s.counterPhoto !== null ? <StatusChip tone="attention">Your photo is being checked</StatusChip> : <StatusChip tone="critical">No photo</StatusChip>}
                </span>
                {s.missedOn !== null && <span className="block text-xs text-muted">Planned visit on {formatDate(s.missedOn)} was missed</span>}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {v.letter !== null && (
        <details className="rounded-panel border border-border p-3">
          <summary className="cursor-pointer font-medium">Read the letter</summary>
          <p className="mt-2 whitespace-pre-line leading-relaxed">{v.letter}</p>
        </details>
      )}
    </div>
  );
}

function Detail({ v, people }: { v: DisputeView; people: readonly Person[] }) {
  const d = v.dispute;
  const awaiting = d.status === "with_retailer";
  return (
    <div className="min-w-0 space-y-6">
      <Link to={pagePath("retail", "disputes")} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-primary lg:hidden">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /> All disputes
      </Link>
      <ScreenHeader
        title={
          <>
            {formatAed(d.amount)} disputed · <span className="font-mono text-base">{d.id}</span>
          </>
        }
        chips={
          <>
            <StatusChip tone={awaiting ? "attention" : "neutral"}>{awaiting ? "Awaiting your reply" : DISPUTE_STATUS_LABEL[d.status]}</StatusChip>
            <StatusChip>{DISPUTE_REASON_LABEL[d.reason]}</StatusChip>
            {v.clock !== null && awaiting && <StatusChip tone={v.clock.tone}>Reply {v.clock.label.toLowerCase()}</StatusChip>}
          </>
        }
        meta={`${v.line?.description ?? ""}${v.claim !== null ? ` · on your deduction ${v.claim.id}` : ""}`}
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel title="Crescent Bay's evidence" actions={<RulesChip label="Evidence gate" />}>
          <TheirCase v={v} />
        </Panel>
        <Panel title={awaiting ? "Your response" : "Where it stands"}>
          {awaiting ? <ReplyForm v={v} /> : <p className="text-sm text-muted">{d.status === "responded" ? "Your reply is with Crescent Bay. You will see their decision here." : d.outcome !== null ? `Closed: ${formatAed(d.outcome.recovered)} kept by Crescent Bay, ${formatAed(d.outcome.accepted)} accepted.` : "Closed."}</p>}
        </Panel>
      </div>
      <Panel title="Thread">
        <Thread entries={v.thread} people={people} />
      </Panel>
    </div>
  );
}

/** One dispute for the Retail Partner: their evidence beside his reply (Act 3). The list stays beside it on a wide screen. */
export default function RetailDisputeRecord({ id }: { id: string }) {
  const slice = useWorldSlice(RETAIL_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const partnerId = scopeFor(role, slice.data.people).partnerId ?? "";
    const v = disputeView(slice.data, id, asOf);
    return { v: v !== null && visibleToPartner(v.dispute, partnerId) ? v : null, list: partnerDisputes(slice.data, asOf, partnerId) as PartnerDispute[], people: slice.data.people };
  }, [slice.data, id, asOf, role]);
  return (
    <Loaded slice={{ ...slice, data: view }} label="This dispute" skeleton={<PageSkeleton />}>
      {({ v, list, people }) => (
        <div className="grid items-start gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className="hidden lg:block">
            <PartnerDisputeList disputes={list} selectedId={id} />
          </div>
          {v === null ? (
            <EmptyState icon={<FileSearch />} title={`Dispute ${id} was not found`} body="Only disputes on your own deductions are shown here." action={<Link to={pagePath("retail", "disputes")} className="text-primary underline">All disputes</Link>} />
          ) : (
            <Detail v={v} people={people} />
          )}
        </div>
      )}
    </Loaded>
  );
}
