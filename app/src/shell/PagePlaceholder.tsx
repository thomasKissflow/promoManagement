import { scopeFor } from "@/app/identity";
import { ROLES, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import type { SummaryScope } from "@/services/contracts";
import { useDataSourceLabel, usePeople, useWorldSummary } from "@/services/hooks";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { LIVE_COUNTS_ERROR, placeholderStats } from "./placeholderStats";

/** Live counts from the services seam, so the data layer is visibly real before the screens are. */
function LiveCounts({ role, scope }: { role: RoleKey; scope: SummaryScope }) {
  const dataSource = useDataSourceLabel();
  const summary = useWorldSummary(scope);
  if (summary.isPending) return <Skeleton className="h-16 w-full" />;
  if (summary.isError) return <ErrorState compact title={LIVE_COUNTS_ERROR.title} body={LIVE_COUNTS_ERROR.body} onAction={() => void summary.refetch()} actionLabel={LIVE_COUNTS_ERROR.actionLabel} />;
  return (
    <section aria-label="Live counts" className="rounded-panel border border-border p-4">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold">Live from your records</h2>
        <StatusChip tone="neutral">{dataSource}</StatusChip>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {placeholderStats(role, summary.data).map((s) => (
          <div key={s.label} className="min-w-0">
            <dt className="truncate text-xs text-muted">{s.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The counts wait for the session scope, so an external role never sees distributor-wide figures, even briefly. */
function ScopedLiveCounts({ role }: { role: RoleKey }) {
  const people = usePeople();
  if (people.isPending) return <Skeleton className="h-16 w-full" />;
  if (people.isError) return <ErrorState compact title={LIVE_COUNTS_ERROR.title} body={LIVE_COUNTS_ERROR.body} onAction={() => void people.refetch()} actionLabel={LIVE_COUNTS_ERROR.actionLabel} />;
  return <LiveCounts role={role} scope={scopeFor(role, people.data)} />;
}

/** Honest scaffold: the shell and data are real, the screen arrives in the final pass (plan 2G merged into it, D20). */
export function PagePlaceholder({ role, page }: { role: RoleKey; page: NavPage }) {
  return (
    <div className="space-y-4 p-6">
      <EmptyState icon={<page.icon />} title={`${page.label} is built in the final pass`} body={`${ROLES[role].label} · ${page.archetype} page · ${TIER_LABEL[page.tier]}. The navigation, design system, shell and data behind it are live.`} />
      <ScopedLiveCounts role={role} />
    </div>
  );
}
