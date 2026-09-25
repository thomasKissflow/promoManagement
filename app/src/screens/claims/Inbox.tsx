import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Inbox as InboxIcon } from "lucide-react";
import { pagePath } from "@/app/roles";
import { formatAed, formatDateTime, formatPct } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { cn } from "@/lib/cn";
import { CLAIM_FORMAT_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { INBOX_KEYS, inboxRows, type InboxFilter, type InboxRow } from "./inbox.logic";

const CHANNEL: Record<InboxRow["claim"]["channel"], { label: string; simulated: boolean }> = {
  email_inbox: { label: "Email inbox", simulated: true },
  whatsapp_inbox: { label: "WhatsApp inbox", simulated: true },
  partner_upload: { label: "Partner upload", simulated: false }
};
const LANGUAGE = { en: "EN", ar: "AR", "en+ar": "EN + AR" } as const;

export default function Inbox() {
  const slice = useWorldSlice(INBOX_KEYS);
  const navigate = useNavigate();
  const [filter, setFilter] = useState<InboxFilter>("open");
  const rows = useMemo(() => (slice.data === undefined ? undefined : { open: inboxRows(slice.data, "open"), all: inboxRows(slice.data, "all") }), [slice.data]);
  const state = { ...slice, data: rows };
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Documents read by Claim Intake"
        meta={rows === undefined ? "Loading the inbox" : `${rows.all.length} documents · ${rows.open.length} still need a decision`}
        chips={<StatusChip>Email and WhatsApp inboxes are simulated</StatusChip>}
      />
      <div role="group" aria-label="Show" className="flex gap-1">
        {(["open", "all"] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("h-8 rounded-control border px-3 text-sm", filter === f ? "border-primary bg-primary-soft font-medium text-primary" : "border-border hover:bg-surface")}>
            {f === "open" ? "Needs a decision" : "All documents"}
          </button>
        ))}
      </div>
      <Panel title={filter === "open" ? "Needs a decision" : "All documents"} bodyClassName="p-0">
        <Loaded slice={state} label="The inbox" skeleton={<Skeleton className="m-4 h-48" />}>
          {(r) => (
            <DataTable<InboxRow>
              caption="Documents read by Claim Intake"
              rows={r[filter]}
              rowKey={(x) => x.claim.id}
              onRowClick={(x) => navigate(recordHref("claims", "claim", x.claim.id) ?? pagePath("claims", "inbox"))}
              rowLabel={(x) => `Open ${x.claim.id} from ${x.partnerName}`}
              empty={
                <div className="p-4">
                  <EmptyState icon={<InboxIcon />} title="Nothing needs a decision" body="Every document the agents read has been decided or settled. Switch to All documents to see them." />
                </div>
              }
              columns={[
                {
                  key: "doc",
                  header: "Document",
                  cell: (x) => (
                    <span className="block py-1.5">
                      <span className="block font-mono text-xs">{x.claim.id}</span>
                      <span className="block text-xs text-muted">
                        {CLAIM_FORMAT_LABEL[x.claim.format]} · {LANGUAGE[x.claim.language]} · {x.lines} lines
                      </span>
                    </span>
                  )
                },
                { key: "partner", header: "Retailer", cell: (x) => x.partnerName },
                { key: "received", header: "Received", hideOnMobile: true, cell: (x) => <span className="whitespace-nowrap">{formatDateTime(x.claim.receivedAt)}</span> },
                {
                  key: "channel",
                  header: "Channel",
                  hideOnMobile: true,
                  cell: (x) => (
                    <span className="inline-flex items-center gap-1.5">
                      {CHANNEL[x.claim.channel].label}
                      {CHANNEL[x.claim.channel].simulated && <StatusChip>Simulated</StatusChip>}
                    </span>
                  )
                },
                {
                  key: "read",
                  header: "Read",
                  hideOnMobile: true,
                  cell: (x) =>
                    x.claim.intakeSource === "manual" ? (
                      <StatusChip>Entered by hand</StatusChip>
                    ) : (
                      <StatusChip tone="ai">{x.claim.intakeConfidence === null ? "Read by AI" : `Read by AI · ${formatPct(x.claim.intakeConfidence)} at intake`}</StatusChip>
                    )
                },
                { key: "promotion", header: "Promotion", hideOnMobile: true, cell: (x) => x.promotionName ?? <span className="text-muted">Not identified</span> },
                {
                  key: "amount",
                  header: "Amount",
                  align: "end",
                  cell: (x) => (
                    <span className="block whitespace-nowrap">
                      <span className="block font-medium">{formatAed(x.claim.documentTotal)}</span>
                      <span className="block text-xs text-muted">{x.claim.status === "open" ? `${formatAed(x.undecided)} undecided` : x.claim.status === "void" ? "Void" : "Closed"}</span>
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
