import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useNow } from "@/services/clock-context";
import { aiFooter, type AiState } from "./geometry";

export interface AiCardProps {
  title: string;
  tag?: "AI" | "AI + rules";
  state: AiState;
  children?: ReactNode;
  basis?: string;
  model?: string;
  generatedAt?: string;
  rulesVerdict?: ReactNode;
  sources?: ReactNode;
  now?: number;
  connectsIn?: string;
  /** A preview whose text is illustrative, written by code from the computed facts (2E scope), not a stored model output. */
  illustrative?: boolean;
  /** Phase 7: why the model was not used for this card (the footer says so instead of "connects in"). */
  offReason?: string;
  /** Phase 7: the model is writing this card now. */
  pending?: boolean;
  /** Controls or figures after the footer text (regenerate, tokens). */
  footerExtra?: ReactNode;
  className?: string;
}

/** AI output only (teal is reserved for it). Full hairline border, no side stripe. */
export function AiCard({ title, tag = "AI", state, children, basis, model, generatedAt, rulesVerdict, sources, now, connectsIn, illustrative, offReason, pending, footerExtra, className }: AiCardProps) {
  const clockNow = useNow();
  if (pending === true) {
    return (
      <section className={cn("rounded-panel border border-ai-border bg-ai-soft p-3 text-sm", className)} aria-label={`${tag}: ${title}`} aria-busy="true">
        <header className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="rounded-[4px] bg-ai px-1.5 py-px text-xs font-semibold text-on-ai">{tag}</span>
          <span className="font-medium text-ai">{title}</span>
          {rulesVerdict !== undefined && <span className="ms-auto">{rulesVerdict}</span>}
        </header>
        <p className="animate-pulse leading-relaxed text-muted">The model is writing this from the computed facts…</p>
        <footer className="mt-2 text-xs text-muted">{[`Asking ${model ?? "Gemini"}`, ...(basis !== undefined ? [`basis: ${basis}`] : [])].join(" · ")}</footer>
      </section>
    );
  }
  // A preview may carry a stored or illustrative text (2E scope): it shows, and the footer says it is stored.
  const storedPreview = state === "preview" && children !== undefined;
  const showBody = state === "ready" || state === "stale" || storedPreview;
  return (
    <section className={cn("rounded-panel border border-ai-border bg-ai-soft p-3 text-sm", className)} aria-label={`${tag}: ${title}`}>
      <header className="mb-1.5 flex flex-wrap items-center gap-2">
        <span className="rounded-[4px] bg-ai px-1.5 py-px text-xs font-semibold text-on-ai">{tag}</span>
        <span className="font-medium text-ai">{title}</span>
        {rulesVerdict !== undefined && <span className="ms-auto">{rulesVerdict}</span>}
      </header>
      {showBody && children !== undefined && <div className="leading-relaxed text-ink">{children}</div>}
      {state === "preview" && !storedPreview && (
        <p className="leading-relaxed text-ink">
          {offReason !== undefined ? "Nothing is stored for this card. The computed facts on this screen are unaffected." : "This is where the model's explanation appears once AI is connected. Nothing shown here is AI output yet."}
        </p>
      )}
      {state === "unavailable" && <p className="leading-relaxed text-ink">The model can&apos;t be reached. The computed facts on this screen are unaffected.</p>}
      <footer className="mt-2 flex flex-wrap items-center gap-x-3 text-xs text-muted">
        <span>{aiFooter({ state, model, basis, generatedAt, now: now ?? clockNow, connectsIn, stored: storedPreview, illustrative, offReason })}</span>
        {footerExtra}
        {sources !== undefined && showBody && (
          <details className="group">
            <summary className="cursor-pointer text-ai hover:underline">Sources</summary>
            <div className="mt-1 text-ink">{sources}</div>
          </details>
        )}
      </footer>
    </section>
  );
}
