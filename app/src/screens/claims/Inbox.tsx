// Deductions (rebase T3.4, design v2 §2.7, §5 Claims Analyst: the inbox becomes Deductions): every deduction by stage
// and channel, the reader said honestly (F7), its classification and the activity it is linked or proposed to; and the
// documents waiting in each channel, read into a deduction at Intake (the portal claim in the analyst's session, D36).
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Inbox as InboxIcon } from "lucide-react";
import { pagePath } from "@/app/roles";
import { cn } from "@/lib/cn";
import { formatAed, formatDateTime } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { useSession } from "@/app/session";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { DeductionIntake } from "./DeductionIntake";
import { DEDUCTIONS_KEYS, deductionCounts, deductionRows, FILTER_LABEL, type DeductionFilter, type DeductionRow } from "./deductions.logic";

const FILTERS: DeductionFilter[] = ["open", "claim", "intake", "matching", "closed", "all"];
const STAGE_TONE: Record<string, "attention" | "primary" | "proof" | "neutral"> = { "DED.INTAKE": "attention", "DED.MATCH": "primary", "DED.CLOSE": "primary", "DED.DONE": "proof" };
const LINK_WORD = { linked: "Linked", requested: "Link requested (M2)", proposed: "Proposed" } as const;

export default function Inbox() {
  const slice = useWorldSlice(DEDUCTIONS_KEYS);
  const navigate = useNavigate();
  const { role } = useSession();
  const [filter, setFilter] = useState<DeductionFilter>("open");
  const view = useMemo(() => (slice.data === undefined ? undefined : { rows: deductionRows(slice.data, filter), counts: deductionCounts(slice.data) }), [slice.data, filter]);
  const state = { ...slice, data: view };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Deductions"
        meta={view === undefined ? "Loading the deductions" : `${view.counts.byFilter.all} deductions · ${view.counts.byFilter.open} need work (${formatAed(view.counts.openAmount)})`}
        chips={<StatusChip>Email and WhatsApp inboxes are simulated</StatusChip>}
      />
      <Loaded slice={state} label="Deductions by channel" skeleton={<Skeleton className="h-12 w-full" />}>
        {(v) => (
          <section aria-label="Deductions by channel">
            <ul className="flex flex-wrap gap-2">
              {v.counts.byChannel.map((c) => (
                <li key={c.channel} className="rounded-control border border-border px-3 py-1.5 text-sm">
                  <span className="font-medium">{c.label}</span> <span className="tabular-nums text-muted">· {c.count} · {formatAed(c.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Loaded>
      {role === "claims" && <DeductionIntake />}
      <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("h-8 rounded-control border px-3 text-sm", filter === f ? "border-primary bg-primary-soft font-medium text-primary" : "border-border hover:bg-surface")}>
            {FILTER_LABEL[f]}
            {view !== undefined && <span className="ms-1.5 tabular-nums text-muted">{view.counts.byFilter[f]}</span>}
          </button>
        ))}
      </div>
      <Panel title={FILTER_LABEL[filter]} bodyClassName="p-0">
        <Loaded slice={state} label="The deductions" skeleton={<Skeleton className="m-4 h-48" />}>
          {(v) => (
            <DataTable<DeductionRow>
              caption="Deductions by stage and channel"
              rows={v.rows}
              rowKey={(x) => x.claim.id}
              onRowClick={(x) => navigate(recordHref(role, "claim", x.claim.id) ?? pagePath("claims", "inbox"))}
              rowLabel={(x) => `Open ${x.claim.id} from ${x.partnerName}`}
              empty={
                <div className="p-4">
                  <EmptyState icon={<InboxIcon />} title="Nothing here" body="No deduction is at this stage. Switch to All deductions to see every one." />
                </div>
              }
              columns={[
                {
                  key: "doc",
                  header: "Deduction",
                  cell: (x) => (
                    <span className="block py-1.5">
                      <span className="block font-mono text-xs">{x.claim.id}</span>
                      <span className="block text-xs text-muted">
                        {x.channelLabel} · {x.lines} {x.lines === 1 ? "line" : "lines"}
                      </span>
                    </span>
                  )
                },
                { key: "partner", header: "Customer", cell: (x) => x.partnerName },
                {
                  key: "stage",
                  header: "Stage",
                  cell: (x) => (
                    <span className="flex flex-wrap items-center gap-1.5 py-1">
                      <StatusChip tone={x.stageCode === null ? "neutral" : (STAGE_TONE[x.stageCode] ?? "neutral")}>{x.stageLabel}</StatusChip>
                      {x.classification !== null && <StatusChip>{x.classification}</StatusChip>}
                    </span>
                  )
                },
                { key: "received", header: "Received", hideOnMobile: true, cell: (x) => <span className="whitespace-nowrap">{formatDateTime(x.claim.receivedAt)}</span> },
                {
                  key: "read",
                  header: "Read",
                  hideOnMobile: true,
                  cell: (x) => (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <StatusChip tone={x.readBy.ai ? "ai" : "neutral"}>{x.readBy.label}</StatusChip>
                      {x.simulated && <StatusChip>Simulated</StatusChip>}
                    </span>
                  )
                },
                {
                  key: "activity",
                  header: "Activity",
                  hideOnMobile: true,
                  cell: (x) =>
                    x.activity === null ? (
                      <span className="text-muted">Not matched yet</span>
                    ) : (
                      <span className="block">
                        <span className="block">{x.activity.name}</span>
                        <span className="block text-xs text-muted">{LINK_WORD[x.activity.state]}</span>
                      </span>
                    )
                },
                {
                  key: "amount",
                  header: "Amount",
                  align: "end",
                  cell: (x) => (
                    <span className="block whitespace-nowrap">
                      <span className="block font-medium">{formatAed(x.amount)}</span>
                      <span className="block text-xs text-muted">{x.claim.status === "void" ? "Void" : x.undecided > 0 ? `${formatAed(x.undecided)} undecided` : "Every line decided"}</span>
                    </span>
                  )
                }
              ]}
            />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
