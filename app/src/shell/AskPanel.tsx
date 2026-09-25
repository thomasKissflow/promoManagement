import { lazy, Suspense } from "react";
import { X } from "lucide-react";
import { Skeleton } from "@/ui/Skeleton";

// Loaded when Ask first opens, so the tools and engines it uses stay out of the first page load.
const Copilot = lazy(() => import("@/screens/copilot/Copilot").then((m) => ({ default: m.Copilot })));

/**
 * Docked copilot panel (never a floating bubble). On a phone it sits in a modal dialog (Shell), and following an
 * action or a source closes it so the record is visible.
 */
export function AskPanel({ onClose, modal = false }: { onClose: () => void; modal?: boolean }) {
  return (
    <aside
      aria-label="Ask"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="flex h-full w-[min(400px,100vw)] shrink-0 flex-col border-s border-border bg-bg"
    >
      <header className="flex h-12 items-center gap-2 border-b border-border px-4">
        <span className="rounded-[4px] bg-ai px-1.5 py-px text-xs font-semibold text-on-ai">AI</span>
        <h2 className="text-md font-semibold">Ask</h2>
        <button type="button" onClick={onClose} aria-label="Close Ask" className="ms-auto inline-flex size-8 items-center justify-center rounded-control hover:bg-surface">
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading Ask" className="space-y-2 p-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-24 w-full" />
          </div>
        }
      >
        <Copilot onNavigate={() => (modal ? onClose() : undefined)} />
      </Suspense>
    </aside>
  );
}
