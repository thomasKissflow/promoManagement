import type { ReactNode } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

/**
 * Says what happened and what to do next. Use it for a whole route (ErrorBoundary) or scoped to one widget,
 * so a failed secondary read never blanks the page (spec §6).
 */
export function ErrorState({ title, body, actionLabel = "Reload", onAction, secondary, compact = false, className }: { title: string; body: string; actionLabel?: string; onAction?: () => void; secondary?: ReactNode; compact?: boolean; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-2 rounded-panel border border-critical/25 bg-critical-soft text-center", compact ? "px-4 py-5" : "px-6 py-10", className)}>
      <TriangleAlert className="size-6 text-critical-ink" aria-hidden />
      <p className="text-md font-semibold text-ink">{title}</p>
      <p className="max-w-prose text-sm text-muted">{body}</p>
      {(onAction !== undefined || secondary !== undefined) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {onAction !== undefined && (
            <Button variant="secondary" icon={<RotateCw />} onClick={onAction}>
              {actionLabel}
            </Button>
          )}
          {secondary}
        </div>
      )}
    </div>
  );
}
