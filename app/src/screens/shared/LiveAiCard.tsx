import type { ReactNode } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import type { LiveAi } from "@/ai/useLiveAi";
import { AI_MODEL } from "@/ai/config";
import type { AiOutput, AiState } from "@/domain/types";
import { Button } from "@/ui/Button";
import { AiCard } from "@/ui/signature/AiCard";

/** What the card shows when the model is not used: the stored or illustrative text the screen had before Phase 7. */
export interface AiFallback {
  state: AiState;
  model?: string;
  basis?: string;
  generatedAt?: string;
  illustrative?: boolean;
  body?: ReactNode;
}

/** A live text: English paragraphs, then the Arabic right to left when there is one. */
export function LiveText({ o }: { o: Pick<AiOutput, "text" | "textAr"> }) {
  return (
    <div className="space-y-2">
      <div className="space-y-1.5">
        {o.text.split(/\n+/).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      {o.textAr !== null && (
        <div lang="ar" dir="rtl" className="space-y-1.5 border-t border-ai-border pt-2">
          {o.textAr.split(/\n+/).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * An AI card driven by a live model call (Phase 7): the stored live output when there is one (model, basis, age,
 * tokens), "writing" while the call runs, and otherwise the screen's fallback with the reason the model was not used.
 */
export function LiveAiCard({
  ai, title, tag, basis, fallback, render, rulesVerdict, sources, action, className
}: {
  ai: LiveAi;
  title: string;
  tag: AiOutput["tag"];
  basis: string;
  fallback: AiFallback;
  render?: (o: AiOutput) => ReactNode;
  rulesVerdict?: ReactNode;
  sources?: ReactNode;
  /** For drafts a person asks for (auto off): the button that asks the model. */
  action?: string;
  className?: string;
}) {
  const o = ai.live;
  if (o !== null && !ai.pending) {
    const tokens = o.live === undefined ? null : o.live.inputTokens + o.live.outputTokens;
    return (
      <AiCard
        title={title}
        tag={tag}
        state="ready"
        model={o.model}
        basis={o.basis}
        generatedAt={o.generatedAt}
        rulesVerdict={rulesVerdict}
        sources={sources}
        className={className}
        footerExtra={
          <>
            {tokens !== null && <span className="tabular-nums">{tokens.toLocaleString("en-US")} tokens</span>}
            {ai.reason === null && (
              <Button size="sm" variant="ghost" icon={<RefreshCw />} onClick={ai.generate}>
                Regenerate
              </Button>
            )}
          </>
        }
      >
        {render !== undefined ? render(o) : <LiveText o={o} />}
      </AiCard>
    );
  }
  if (ai.pending || (ai.auto && ai.reason === null && ai.error === null)) {
    return <AiCard title={title} tag={tag} state="ready" pending model={AI_MODEL} basis={basis} rulesVerdict={rulesVerdict} className={className} />;
  }
  const offReason = ai.error !== null ? `the model call failed (${ai.error.replace(/\.$/, "")})` : (ai.reason ?? "not asked yet");
  return (
    <AiCard
      title={title}
      tag={tag}
      state={fallback.state}
      model={fallback.model}
      basis={fallback.basis}
      generatedAt={fallback.generatedAt}
      illustrative={fallback.illustrative}
      offReason={offReason}
      rulesVerdict={rulesVerdict}
      sources={sources}
      className={className}
      footerExtra={
        ai.reason === null && (ai.auto || ai.error !== null || action !== undefined) ? (
          <Button size="sm" variant={action !== undefined && ai.error === null ? "secondary" : "ghost"} icon={action !== undefined && ai.error === null ? <Sparkles /> : <RefreshCw />} onClick={ai.generate}>
            {ai.error !== null ? "Try again" : (action ?? "Ask the model")}
          </Button>
        ) : undefined
      }
    >
      {fallback.body}
    </AiCard>
  );
}
