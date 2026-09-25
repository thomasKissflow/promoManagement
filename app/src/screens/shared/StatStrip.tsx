import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export interface Stat {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** Every number drills to its records (PRODUCT principle 3). */
  to?: string;
}

/** A dense row of labelled figures, as a named region: not the big-number card template (DESIGN-DIRECTION §7, §12). */
export function StatStrip({ stats, label }: { stats: Stat[]; label: string }) {
  return (
    <section aria-label={label}>
      <dl className="grid grid-cols-2 divide-border rounded-panel border border-border sm:grid-cols-3 lg:grid-cols-5 lg:divide-x rtl:divide-x-reverse">
      {stats.map((s) => {
        const body = (
          <>
            <dt className="truncate text-xs text-muted">{s.label}</dt>
            <dd className="mt-0.5 text-md font-semibold tabular-nums">{s.value}</dd>
            {s.note !== undefined && <dd className="truncate text-xs text-muted">{s.note}</dd>}
          </>
        );
        return (
          <div key={s.label} className="min-w-0 border-b border-border px-4 py-3 last:border-b-0 lg:border-b-0">
            {s.to !== undefined ? (
              <Link to={s.to} className="block rounded-control hover:text-primary">
                {body}
              </Link>
            ) : (
              body
            )}
          </div>
        );
      })}
      </dl>
    </section>
  );
}
