import * as Menu from "@radix-ui/react-dropdown-menu";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { MoveRight } from "lucide-react";
import { pagePath } from "@/app/roles";
import { actorFor } from "@/app/identity";
import type { DisputeStatus } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { DISPUTE_REASON_LABEL, DISPUTE_STATUS_LABEL } from "../shared/labels";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { SavedNote } from "../shared/SavedNote";
import { ScreenHeader } from "../shared/ScreenHeader";
import { useWrite } from "../shared/useWrite";
import { BOARD_KEYS, disputeBoard, moveTargets, type BoardCard } from "./disputes.logic";

function MoveMenu({ card }: { card: BoardCard }) {
  const write = useWrite((s, to: DisputeStatus) => s.disputes.move(card.dispute.id, to, actorFor("claims")));
  const targets = moveTargets(card.dispute);
  if (targets.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Menu.Root>
        <Menu.Trigger aria-label={`Move ${card.dispute.id}`} className="inline-flex h-7 items-center gap-1.5 rounded-control border border-border px-2 text-xs hover:bg-surface">
          <MoveRight className="size-3.5" aria-hidden /> Move
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="start" sideOffset={4} className="z-50 min-w-44 rounded-panel border border-border bg-bg p-1 text-sm text-ink shadow-popover">
            {targets.map((t) => (
              <Menu.Item key={t} onSelect={() => void write.run(t).catch(() => undefined)} className="cursor-pointer rounded-control px-2 py-1.5 outline-none data-[highlighted]:bg-surface">
                Move to {DISPUTE_STATUS_LABEL[t]}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <SavedNote saved={write.saved} error={write.error} />
    </div>
  );
}

function Card({ card }: { card: BoardCard }) {
  const d = card.dispute;
  return (
    <li className="space-y-2 rounded-panel border border-border bg-bg p-3 text-sm">
      <Link to={recordHref("claims", "dispute", d.id) ?? pagePath("claims", "disputes")} className="block space-y-1 rounded-control hover:text-primary">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-xs">{d.id}</span>
          <span className="whitespace-nowrap font-semibold tabular-nums">{formatAed(d.amount)}</span>
        </span>
        <span className="block font-medium">{card.party}</span>
        <span className="block truncate font-mono text-xs text-muted">{card.subject}</span>
        {card.route !== null && <span className="block text-xs text-muted">Route: {card.route}</span>}
      </Link>
      <div className="flex flex-wrap gap-1">
        <StatusChip>{DISPUTE_REASON_LABEL[d.reason]}</StatusChip>
        {card.clock !== null && <StatusChip tone={card.clock.tone}>{card.clock.label}</StatusChip>}
        {d.outcome !== null && d.outcome.recovered > 0 && <StatusChip tone="proof">Recovered {formatAed(d.outcome.recovered)}</StatusChip>}
      </div>
      <MoveMenu card={card} />
    </li>
  );
}

/** Disputes as a board: Raised → With retailer → Responded → Resolved / Written off, with SLA clocks (Act 2, 3). */
export default function DisputesBoard() {
  const slice = useWorldSlice(BOARD_KEYS);
  const asOf = useAsOf();
  const board = useMemo(() => (slice.data === undefined ? undefined : disputeBoard(slice.data, asOf)), [slice.data, asOf]);
  const open = board?.slice(0, 3).reduce((a, c) => a + c.cards.length, 0) ?? 0;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Disputes" meta={board === undefined ? "Loading the board" : `${open} open · reply clocks from the dispute policy`} />
      <Loaded slice={{ ...slice, data: board }} label="The disputes board" skeleton={<Skeleton className="h-64 w-full" />}>
        {(cols) => (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {cols.map((c) => (
              <section key={c.status} aria-label={c.label} className="min-w-0 space-y-2 rounded-panel bg-surface p-2">
                <header className="flex items-baseline justify-between gap-2 px-1">
                  <h2 className="text-sm font-semibold">
                    {c.label} <span className="font-normal text-muted tabular-nums">· {c.cards.length}</span>
                  </h2>
                  <span className="text-xs text-muted tabular-nums">{formatAed(c.total, { compact: true })}</span>
                </header>
                {c.cards.length === 0 ? (
                  <p className="px-1 py-3 text-xs text-muted">No disputes here.</p>
                ) : (
                  <ul className="space-y-2">
                    {c.cards.map((card) => (
                      <Card key={card.dispute.id} card={card} />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </Loaded>
    </div>
  );
}
