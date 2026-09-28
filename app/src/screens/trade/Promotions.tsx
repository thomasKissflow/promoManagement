import { Link } from "react-router-dom";
import { Copy } from "lucide-react";
import { pagePath } from "@/app/roles";
import { formatAed, formatDate } from "@/lib/format";
import { useWorldSlice } from "@/services/hooks";
import { ButtonLink } from "@/ui/ButtonLink";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { promotionsBoard, PROMOTIONS_BOARD_KEYS, type BoardCard, type BoardColumn } from "./promotions.logic";

const promotionLink = (id: string) => recordHref("trade", "promotion", id) ?? pagePath("trade", "promotions");

function Card({ card }: { card: BoardCard }) {
  const p = card.promotion;
  return (
    <li>
      <Link to={promotionLink(p.id)} className="block space-y-1.5 rounded-panel border border-border bg-bg p-3 text-sm hover:border-primary/40 hover:bg-surface">
        <span className="block truncate font-medium">{p.name}</span>
        <span className="block truncate text-xs text-muted">{card.partnerName}</span>
        <span className="block whitespace-nowrap text-xs tabular-nums text-muted">
          {formatDate(p.start)} – {formatDate(p.end)}
        </span>
        <span className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="font-semibold tabular-nums">{formatAed(p.plannedSpend, { compact: true })}</span>
          {card.flag !== null && <StatusChip tone={card.flag.tone}>{card.flag.label}</StatusChip>}
        </span>
      </Link>
    </li>
  );
}

function Column({ col }: { col: BoardColumn }) {
  return (
    <section aria-label={`${col.label}, ${col.cards.length} promotions`} className="w-72 shrink-0 space-y-2 rounded-panel bg-surface p-2">
      <header className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="text-sm font-semibold">
          {col.label} <span className="font-normal text-muted tabular-nums">· {col.cards.length}</span>
        </h2>
        <span className="text-xs text-muted tabular-nums">{formatAed(col.total, { compact: true })}</span>
      </header>
      {col.cards.length === 0 ? (
        <p className="px-1 py-3 text-xs text-muted">No promotions here.</p>
      ) : (
        <ul className="space-y-2">
          {col.cards.map((c) => (
            <Card key={c.promotion.id} card={c} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Trade Marketing's board: every promotion by where it sits in the pipeline, draft to closed and reviewed. */
export default function Promotions() {
  const slice = useWorldSlice(PROMOTIONS_BOARD_KEYS);
  const board = slice.data === undefined ? undefined : promotionsBoard(slice.data);
  const total = board?.reduce((a, c) => a + c.cards.length, 0) ?? 0;
  const flagged = board?.reduce((a, c) => a + c.cards.filter((x) => x.flag !== null).length, 0) ?? 0;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="Promotions board" meta={board === undefined ? "Loading the board" : `${total} promotions · ${flagged} held, sent back, rejected or withdrawn`} actions={<ButtonLink to={`${pagePath("trade", "new")}?drafts=1`} icon={<Copy aria-hidden />}>New from a past promotion</ButtonLink>} />
      <Loaded slice={{ ...slice, data: board }} label="The promotions board" skeleton={<Skeleton className="h-64 w-full" />}>
        {(cols) => (
          <div data-scroll-x className="overflow-x-auto pb-2">
            <div className="flex min-w-max gap-4">
              {cols.map((c) => (
                <Column key={c.key} col={c} />
              ))}
            </div>
          </div>
        )}
      </Loaded>
    </div>
  );
}
