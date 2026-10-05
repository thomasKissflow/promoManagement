import { useMemo } from "react";
import { Receipt } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { ROLES } from "@/app/roles";
import { useSession } from "@/app/session";
import { formatAed } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { SettlementTable } from "./SettlementTable";
import { creditNoteVoid, postingSummary, SETTLEMENT_KEYS, settlementRows } from "./settlements.logic";

/**
 * The Claims Analyst's Settlements and the retail partner's Credit notes (Phase 9 lite): every settlement with its
 * e-invoice style credit note and its posting to the simulated ERP. The partner sees only its own.
 */
export default function Settlements() {
  const slice = useWorldSlice(SETTLEMENT_KEYS);
  const { role, presenter } = useSession();
  const external = ROLES[role].side === "external";
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const rows = settlementRows(slice.data, { partnerId: scopeFor(role, slice.data.people).partnerId });
    return { rows, sum: postingSummary(rows) };
  }, [slice.data, role]);
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <ScreenHeader
        title={external ? "Credit notes issued to you" : "Settlements and credit notes"}
        meta={external ? `From ${ROLES.claims.org}: each opens as an e-invoice style document with English and Arabic headings` : "Every settlement, its e-invoice style credit note and its posting to the ERP"}
        chips={<StatusChip>Simulated ERP</StatusChip>}
      />
      <Loaded slice={{ ...slice, data: view }} label="Settlements" skeleton={<Skeleton className="h-64 w-full" />}>
        {({ rows, sum }) =>
          rows.length === 0 ? (
            <EmptyState icon={<Receipt />} title={external ? "No credit notes yet" : "Nothing settled yet"} body="When a settlement is approved, its credit note appears here with its posting to the ERP." />
          ) : (
            <div className="space-y-5">
              <StatStrip
                label="ERP posting"
                stats={[
                  { label: "Queued for the ERP", value: String(sum.queued), note: `${formatAed(sum.queuedAmount)} over ${sum.queuedLines} lines` },
                  { label: "Posted to the ERP", value: String(sum.posted), note: formatAed(sum.postedAmount) },
                  { label: "Reversed before posting", value: String(sum.reversed) },
                  { label: "Credit notes", value: String(rows.filter((r) => r.posting.creditNote !== null && !creditNoteVoid(r.posting)).length), note: "issued, not void" }
                ]}
              />
              <Panel title={external ? "Your credit notes" : "Settlements"} bodyClassName="p-0">
                {presenter && !external && sum.queued > 0 && (
                  <p className="border-b border-dashed border-primary/40 bg-primary-soft/40 px-4 py-2 text-sm">
                    <StatusChip tone="primary">Presenter only</StatusChip> Post to ERP (simulated) stands in for the ERP accepting a queued posting and returning its document number.
                  </p>
                )}
                <SettlementTable rows={rows} role={role} showPartner={!external} caption={external ? "Credit notes issued to you" : "Settlements with their credit notes and ERP posting"} />
              </Panel>
            </div>
          )
        }
      </Loaded>
    </div>
  );
}
