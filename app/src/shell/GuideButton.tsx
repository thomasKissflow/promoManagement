import { Presentation } from "lucide-react";
import { cn } from "@/lib/cn";
import { useGuided } from "./GuidedDemo";

/** Presenter only: shows or hides the guided demo (also the G key). Renders nothing for a real user. */
export function GuideButton({ className }: { className?: string }) {
  const guided = useGuided();
  if (guided === null) return null;
  return (
    <button
      type="button"
      onClick={guided.toggle}
      aria-pressed={guided.open}
      aria-keyshortcuts="G"
      title="Guided demo (G)"
      className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-control border px-2 text-sm", guided.open ? "border-primary/40 bg-primary-soft text-primary" : "border-border hover:bg-surface", className)}
    >
      <Presentation className="size-3.5" aria-hidden />
      <span className="sr-only md:not-sr-only">Guided demo</span>
    </button>
  );
}
