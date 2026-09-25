import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Panel({ title, actions, children, className, bodyClassName }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  const headingId = useId();
  const hasHeader = title !== undefined || actions !== undefined;
  return (
    <section aria-labelledby={title !== undefined ? headingId : undefined} className={cn("min-w-0 rounded-panel border border-border bg-bg", className)}>
      {hasHeader && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-border px-4 py-1.5">
          {title !== undefined && (
            <h2 id={headingId} className="text-md font-semibold">
              {title}
            </h2>
          )}
          {actions !== undefined && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
