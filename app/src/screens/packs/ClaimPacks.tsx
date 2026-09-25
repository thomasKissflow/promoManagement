import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Package } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { RoleKey } from "@/domain/types";
import { formatAed, formatDate, formatPct } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AgentChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { PACK_KEYS, PACK_STATUS_LABEL, packRows, type PackRow } from "./claimPack.logic";

/** Claim packs to brand owners: every pack for the Claims Analyst, the brand owner's own for the Principal. */
export default function ClaimPacks() {
  const { role } = useSession();
  const side = role === "principal" ? "principal" : "distributor";
  const navigate = useNavigate();
  const slice = useWorldSlice(PACK_KEYS);
  const rows = useMemo(() => (slice.data === undefined ? undefined : packRows(slice.data, scopeFor(role, slice.data.people))), [slice.data, role]);
  const open = (r: PackRow) => navigate(recordHref(role as RoleKey, "claimPack", r.pack.id) ?? pagePath(role, "claim-packs"));
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={side === "principal" ? "Claim packs from Crescent Bay" : "Claim packs to brand owners"}
        meta={rows === undefined ? "Loading" : side === "principal" ? `${rows.filter((r) => r.pack.status === "submitted").length} awaiting your confirmation` : `${rows.filter((r) => r.pack.status === "draft").length} drafted by the Principal Reporter, waiting for you to submit`}
        chips={side === "distributor" ? <AgentChip name="Principal Reporter" kind="ai+rules" /> : undefined}
      />
      <Panel title={side === "principal" ? "Your claim packs" : "All claim packs"} bodyClassName="p-0">
        <Loaded slice={{ ...slice, data: rows }} label="Claim packs" skeleton={<Skeleton className="m-4 h-40" />}>
          {(r) => (
            <DataTable<PackRow>
              caption="Claim packs"
              rows={r}
              rowKey={(x) => x.pack.id}
              onRowClick={open}
              rowLabel={(x) => `Open ${x.pack.id}, ${PACK_STATUS_LABEL[x.pack.status]}`}
              empty={<div className="p-4"><EmptyState icon={<Package />} title="No claim packs yet" body="The Principal Reporter drafts a pack when a promotion's execution completes." /></div>}
              columns={[
                { key: "id", header: "Pack", cell: (x) => <span className="font-mono text-xs">{x.pack.id}</span> },
                { key: "principal", header: "Brand owner", hideOnMobile: side === "principal", cell: (x) => x.principalName },
                { key: "promotions", header: "Promotions", cell: (x) => x.promotionNames.join(", ") },
                { key: "period", header: "Period", hideOnMobile: true, cell: (x) => <span className="whitespace-nowrap">{formatDate(x.pack.periodStart)} to {formatDate(x.pack.periodEnd)}</span> },
                { key: "status", header: "Status", cell: (x) => <StatusChip tone={x.pack.status === "paid" || x.pack.status === "confirmed" ? "proof" : x.pack.status === "disputed" ? "critical" : "attention"}>{PACK_STATUS_LABEL[x.pack.status]}</StatusChip> },
                { key: "evidence", header: "Evidenced", align: "end", hideOnMobile: true, cell: (x) => formatPct(x.evidenceCoverage) },
                { key: "amount", header: "Amount", align: "end", cell: (x) => <span className="whitespace-nowrap">{formatAed(x.amount)}{x.amountIsLive && <span className="block text-xs text-muted">computed now</span>}</span> }
              ]}
            />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
