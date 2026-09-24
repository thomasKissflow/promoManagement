import { useEffect } from "react";
import { X } from "lucide-react";
import { AiCard } from "@/ui/signature/AiCard";

/** Docked copilot panel (never a floating bubble). The copilot connects in Phase 10. */
export function AskPanel({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <aside aria-label="Ask" className="flex h-full w-[min(380px,100vw)] shrink-0 flex-col border-l border-border bg-bg">
      <header className="flex h-12 items-center gap-2 border-b border-border px-4">
        <span className="rounded-[4px] bg-ai px-1.5 py-px text-xs font-semibold text-on-ai">AI</span>
        <h2 className="text-md font-semibold">Ask</h2>
        <button type="button" onClick={onClose} aria-label="Close Ask" className="ml-auto inline-flex size-8 items-center justify-center rounded-control hover:bg-surface">
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        <AiCard title="Copilot" state="preview" />
        <p className="text-sm text-muted">Ask questions like "Which retailer over-claimed most this quarter?" and get an answer with a chart built from your records. Actions such as drafting a dispute always ask you to confirm first.</p>
      </div>
      <div className="border-t border-border p-3">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question
        </label>
        <textarea id="ask-input" disabled rows={2} placeholder="Which retailer over-claimed most this quarter?" className="w-full resize-none rounded-control border border-border bg-surface p-2 text-sm text-muted" />
        <p className="mt-1 text-xs text-muted">The copilot connects in Phase 10.</p>
      </div>
    </aside>
  );
}
