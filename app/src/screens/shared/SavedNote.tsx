import { Check, TriangleAlert } from "lucide-react";
import { errorMessage } from "@/lib/errors";
import type { Saved } from "./useWrite";

/** Read-back feedback after a write (DESIGN-DIRECTION §10), or the refusal in plain words. Announced politely. */
export function SavedNote({ saved, error }: { saved: Saved | null; error: unknown }) {
  if (error !== null && error !== undefined) {
    return (
      <p role="alert" className="inline-flex items-center gap-1.5 text-sm text-critical-ink">
        <TriangleAlert className="size-4" aria-hidden /> Not saved: {errorMessage(error)}
      </p>
    );
  }
  if (saved === null) return <span aria-live="polite" />;
  return (
    <p aria-live="polite" className="inline-flex items-center gap-1.5 text-sm text-proof">
      <Check className="size-4" aria-hidden /> {saved.target === "demo" ? "Saved to the demo data" : "Saved to Kissflow"} · read back in <span className="tabular-nums">{(saved.ms / 1000).toFixed(1)} s</span>
    </p>
  );
}
