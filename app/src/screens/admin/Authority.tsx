import { useMemo } from "react";
import { Link } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { CircleUser, Wallet } from "lucide-react";
import { formatAed } from "@/lib/format";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { Money } from "@/ui/Money";
import { Panel } from "@/ui/Panel";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { AUTHORITY_KEYS, authorityView, type AuthorityRow, type AuthorityView, type Holder } from "./authority.logic";

const MECHANIC_NAME: Record<string, string> = {
  "mech-listing": "Listing fee",
  "mech-loyalty": "Loyalty co-op"
};

function band(rule: AuthorityRow["rule"]): string {
  const from = formatAed(rule.minAmount, { compact: true });
  return rule.maxAmount === null ? `${from} and above` : `${from} to ${formatAed(rule.maxAmount, { compact: true })}`;
}

function scope(rule: AuthorityRow["rule"]): string {
  const parts: string[] = [];
  if (rule.mechanicIds.length > 0) parts.push(rule.mechanicIds.map((m) => MECHANIC_NAME[m] ?? m).join(" or "));
  if (rule.partnerTiers.length > 0) parts.push(`${rule.partnerTiers.join(" or ")} accounts`);
  return parts.length === 0 ? "Any mechanic, any account tier" : parts.join(" · ");
}

function HolderChip({ holder }: { holder: Holder }) {
  return (
    <span className="flex items-center gap-1.5 text-sm">
      <CircleUser className="size-4 text-muted" aria-hidden />
      {holder.name === null ? <span className="text-muted">No one holds this level yet</span> : <span className="font-medium">{holder.name}</span>}
      <span className="text-muted">· {holder.title}</span>
    </span>
  );
}

function RuleRow({ r }: { r: AuthorityRow }) {
  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{r.rule.label}</p>
          <p className="text-xs text-muted">{band(r.rule)} · {scope(r.rule)}</p>
        </div>
        <StatusChip tone={r.rule.approverLevel === 0 ? "neutral" : r.rule.approverLevel === 2 ? "critical" : "attention"}>
          {r.rule.steps.includes("authority") ? "Funds + authority" : "Funds only"}
        </StatusChip>
      </div>
      <HolderChip holder={r.holder} />
      {r.examples.length === 0 ? (
        <p className="text-xs text-muted">No promotion on record falls in this band.</p>
      ) : (
        <ul aria-label={`${r.rule.label}: example promotions`} className="space-y-1 text-sm">
          {r.examples.map((ex) => (
            <li key={ex.promotionId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-control bg-surface px-2.5 py-1.5">
              <span className="min-w-0 truncate">
                {ex.name} <span className="font-mono text-xs text-muted">{ex.promotionId}</span>
              </span>
              <Money value={ex.amount} className="text-xs font-medium" />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Body({ v }: { v: AuthorityView }) {
  return (
    <div className="space-y-6">
      <Panel title="Every promotion" actions={<RulesChip label="Rules · BR3" />}>
        <p className="flex items-center gap-2 text-sm">
          <Wallet className="size-4 text-muted" aria-hidden /> Goes through the funds step first, whoever the band below sends it to next.
        </p>
        <div className="mt-2">
          <HolderChip holder={v.fundsHolder} />
        </div>
      </Panel>
      <Panel title="Amount × mechanic × tier bands" bodyClassName="p-0">
        <ol aria-label="Authority bands, in the order the engine tries them" className="divide-y divide-border">
          {v.rows.map((r) => (
            <RuleRow key={r.rule.id} r={r} />
          ))}
        </ol>
      </Panel>
      <p className="text-xs text-muted">The most demanding matching band wins when more than one applies; a promotion that matches no band falls back to the General Manager.</p>
      <p className="text-sm text-muted">
        These are the bands today&apos;s promotions route on. The rebase approval rules, presets and approver directory are edited in{" "}
        <Link to={pagePath("admin", "configuration")} className="text-primary hover:underline">
          Configuration
        </Link>
        .
      </p>
    </div>
  );
}

/** Admin · Authority matrix (directory, read-only): the routing engine's bands, who holds each level, and real examples. */
export default function Authority() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(AUTHORITY_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : authorityView(slice.data)), [slice.data]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Authority matrix" meta="Amount × mechanic × account tier decides how far a plan's approval goes, computed by the same engine every promotion runs through (BR3)." chips={<StatusChip>{dataSource}</StatusChip>} />
      <Loaded slice={{ ...slice, data: view }} label="Authority matrix" skeleton={<PageSkeleton />}>
        {(v) => <Body v={v} />}
      </Loaded>
    </div>
  );
}
