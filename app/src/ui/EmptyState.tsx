import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Empty states teach the next action (impeccable product register). */
export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 rounded-panel border border-dashed border-border px-6 py-10 text-center", className)}>
      {icon !== undefined && (
        <div className="text-muted [&_svg]:size-6" aria-hidden>
          {icon}
        </div>
      )}
      <p className="text-md font-semibold">{title}</p>
      {body !== undefined && <p className="max-w-prose text-sm text-muted">{body}</p>}
      {action !== undefined && <div className="mt-2">{action}</div>}
    </div>
  );
}
