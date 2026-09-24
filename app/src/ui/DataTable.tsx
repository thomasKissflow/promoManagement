import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
  width?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  selectedKey?: string;
  empty?: ReactNode;
  caption?: string;
}

/** Dense bordered rows (not cards). Clickable rows are keyboard reachable. */
export function DataTable<T>({ columns, rows, rowKey, onRowClick, selectedKey, empty, caption }: DataTableProps<T>) {
  if (rows.length === 0) return <>{empty ?? null}</>;
  return (
    <div data-scroll-x className="overflow-x-auto">
      <table className="w-full border-collapse text-base">
        {caption !== undefined && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border">
            {columns.map((c) => (
              <th key={c.key} scope="col" style={c.width !== undefined ? { width: c.width } : undefined} className={cn("h-9 px-3 text-left text-xs font-medium text-muted", c.align === "right" && "text-right")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = rowKey(r);
            const click = onRowClick;
            return (
              <tr
                key={k}
                data-selected={selectedKey === k || undefined}
                tabIndex={click !== undefined ? 0 : undefined}
                onClick={click !== undefined ? () => click(r) : undefined}
                onKeyDown={
                  click !== undefined
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          click(r);
                        }
                      }
                    : undefined
                }
                className={cn("h-9 border-b border-border last:border-0", click !== undefined && "cursor-pointer hover:bg-surface focus-visible:bg-surface", selectedKey === k && "bg-primary-soft")}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 tabular-nums", c.align === "right" && "text-right")}>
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
