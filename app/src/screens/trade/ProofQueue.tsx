// The activities whose claim and proof are with the initiator (rebase T3.4): in execution (proof due, or overdue), out in
// a finance rework arm the initiator holds, or with a principal dispute routed to the initiator. Each opens its
// execution and proof record at /trade/execution/:id.
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { recordPath } from "@/app/roles";
import { formatAed } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { PROOF_RECORD_KEYS, proofList } from "./proof.logic";

export function ProofQueue() {
  const slice = useWorldSlice(PROOF_RECORD_KEYS);
  const asOf = useAsOf();
  const items = useMemo(() => (slice.data === undefined ? undefined : proofList(slice.data, asOf)), [slice.data, asOf]);
  return (
    <Panel title="Claims and proof by activity line" bodyClassName="p-0" actions={<RulesChip label="Proof gate by rules" />}>
      <Loaded slice={{ ...slice, data: items }} label="Claims and proof" skeleton={<Skeleton className="m-4 h-24" />}>
        {(xs) =>
          xs.length === 0 ? (
            <p className="p-4 text-sm text-muted">No claim or proof is with you.</p>
          ) : (
            <ul aria-label="Claims and proof with you" className="divide-y divide-border">
              {xs.map((i) => (
                <li key={i.id}>
                  <Link to={recordPath("trade", "execution", i.id)} className="block space-y-1 px-4 py-3 text-sm hover:bg-surface">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate font-medium">{i.name}</span>
                      <span className="shrink-0 tabular-nums">{i.claimed === null ? "No claim yet" : formatAed(i.claimed, { fils: true })}</span>
                    </span>
                    <span className="block truncate text-xs text-muted">
                      <span className="font-mono">{i.id}</span> · {i.partnerName} · {i.task}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <StatusChip tone="primary">{i.stageLabel}</StatusChip>
                      {i.due !== null && <StatusChip tone={i.due.overdue ? "critical" : "neutral"}>{i.due.text}</StatusChip>}
                      {i.via === "deduction" && <StatusChip>Claimed through a deduction</StatusChip>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}
