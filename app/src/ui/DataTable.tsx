import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "start" | "end";
  width?: string;
  /** Hide below the md breakpoint (secondary columns on a phone). */
  hideOnMobile?: boolean;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** What a clickable row opens, read out for keyboard and screen-reader users, e.g. "Open DN-PG-2291". */
  rowLabel?: (row: T) => string;
  selectedKey?: string;
  empty?: ReactNode;
  caption?: string;
}

/** Moves focus to the previous or next clickable row (the grid's arrow keys). */
function moveFocus(e: KeyboardEvent<HTMLTableRowElement>, step: 1 | -1): void {
  const rows = Array.from(e.currentTarget.parentElement?.querySelectorAll<HTMLTableRowElement>("tr[tabindex]") ?? []);
  const next = rows[rows.indexOf(e.currentTarget) + step];
  if (next !== undefined) {
    e.preventDefault();
    next.focus();
  }
}

/**
 * Dense bordered rows (not cards). With `onRowClick` the table is a grid: every row is a tab stop with a label,
 * Enter or Space opens it, the arrow keys move between rows, and the selected row carries aria-selected.
 */
export function DataTable<T>({ columns, rows, rowKey, onRowClick, rowLabel, selectedKey, empty, caption }: DataTableProps<T>) {
  if (rows.length === 0) return <>{empty ?? null}</>;
  const click = onRowClick;
  return (
    <div data-scroll-x className="relative overflow-x-auto">
      <table role={click !== undefined ? "grid" : undefined} className="w-full border-collapse text-base">
        {caption !== undefined && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border">
            {columns.map((c) => (
              <th key={c.key} scope="col" style={c.width !== undefined ? { width: c.width } : undefined} className={cn("h-9 px-3 text-start text-xs font-medium text-muted", c.align === "end" && "text-end", c.hideOnMobile === true && "hidden md:table-cell")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = rowKey(r);
            return (
              <tr
                key={k}
                data-selected={selectedKey === k || undefined}
                aria-selected={click !== undefined ? selectedKey === k : undefined}
                aria-label={click !== undefined ? rowLabel?.(r) : undefined}
                tabIndex={click !== undefined ? 0 : undefined}
                onClick={click !== undefined ? () => click(r) : undefined}
                onKeyDown={
                  click !== undefined
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          click(r);
                        } else if (e.key === "ArrowDown") moveFocus(e, 1);
                        else if (e.key === "ArrowUp") moveFocus(e, -1);
                      }
                    : undefined
                }
                className={cn("h-9 border-b border-border last:border-0", click !== undefined && "cursor-pointer hover:bg-surface focus-visible:bg-surface", selectedKey === k && "bg-primary-soft")}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 tabular-nums", c.align === "end" && "text-end", c.hideOnMobile === true && "hidden md:table-cell")}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
