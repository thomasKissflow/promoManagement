// The final pass's live explanations (F1, G6, F2): the model explains facts code has already computed, the numeric
// guard fills and checks every figure, the text is saved with saveAiOutput and reused while the facts hold. With AI off,
// no key or a failed call, the card shows the stored or illustrative text, labelled with the reason.
import { useLiveAi } from "@/ai/useLiveAi";
import type { Actor, AiOutput } from "@/domain/types";
import { AiCard } from "@/ui/signature/AiCard";
import type { RiskView } from "./approval.logic";
import { forecastExplanationSpec, forecastIllustrative, fundsRiskIllustrative, fundsRiskNoteSpec, guardianIllustrative, guardianNoteSpec, type GuardianNoteFacts } from "./aiFacts.logic";
import { LiveAiCard } from "./LiveAiCard";
import type { ForecastView } from "../trade/builder.logic";

const FORECAST_BASIS = "the forecast engine's drivers and learned returns";

/** F1 · Builder, Forecast & P&L (Act 6): why the range is what it is. */
export function ForecastNote({ promotionId, promotionName, fv, by }: { promotionId: string; promotionName: string; fv: ForecastView; by: Actor }) {
  const spec = forecastExplanationSpec(promotionName, fv);
  const ai = useLiveAi({
    feature: "forecastExplainer",
    kind: "forecast_narrative",
    recordRef: { kind: "promotion", id: promotionId },
    tag: "AI + rules",
    basis: FORECAST_BASIS,
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => r,
    by
  });
  return (
    <LiveAiCard
      ai={ai}
      title="Why this range"
      tag="AI + rules"
      basis={FORECAST_BASIS}
      fallback={{ state: "preview", illustrative: true, basis: "the forecast engine's drivers and learned returns, written by code", body: forecastIllustrative(fv) }}
    />
  );
}

const GUARDIAN_BASIS = "the Guardian's rules, the envelope position and the ranked lines";

/**
 * G6 · Budget Guardian (Acts 6–7): why it proposes this line. Live while the live check proposes a move; otherwise the
 * stored note from its run shows, labelled as stored.
 */
export function GuardianNote({ promotionId, facts, stored, by }: { promotionId: string; facts: GuardianNoteFacts | null; stored: AiOutput | null; by: Actor }) {
  const spec = facts === null ? null : guardianNoteSpec(facts);
  const ai = useLiveAi({
    feature: "guardianNote",
    kind: "reallocation_note",
    recordRef: spec === null ? null : { kind: "promotion", id: promotionId },
    tag: "AI + rules",
    basis: GUARDIAN_BASIS,
    factsKey: spec?.key ?? "",
    prompt: () => spec?.prompt() ?? null,
    toText: (r) => r,
    by
  });
  const storedFallback = stored === null || stored.live !== undefined ? null : stored;
  if (spec === null || facts === null) {
    if (stored === null) return null;
    return (
      <AiCard title="Why this line" tag={stored.tag} state="preview" model={stored.model} basis={stored.basis} generatedAt={stored.generatedAt} offReason="the live check proposes no move now, so this is the stored note from the run">
        {stored.text}
      </AiCard>
    );
  }
  return (
    <LiveAiCard
      ai={ai}
      title="Why this line"
      tag="AI + rules"
      basis={GUARDIAN_BASIS}
      fallback={
        storedFallback !== null
          ? { state: "preview", model: storedFallback.model, basis: storedFallback.basis, generatedAt: storedFallback.generatedAt, body: storedFallback.text }
          : { state: "preview", illustrative: true, basis: "the Guardian's rules, written by code", body: guardianIllustrative(facts) }
      }
    />
  );
}

const RISK_BASIS = "the funds risk score's three parts and the retailer's history";

/** F2 · Funds approvals (Act 7): one line on why the score is what it is. The score itself is Rules. */
export function FundsRiskNote({ promotionId, risk, banner, by }: { promotionId: string; risk: RiskView; banner: string; by: Actor }) {
  const spec = fundsRiskNoteSpec(risk, banner);
  const ai = useLiveAi({
    feature: "fundsRiskNote",
    kind: "funds_risk_note",
    recordRef: { kind: "promotion", id: promotionId },
    tag: "AI + rules",
    basis: RISK_BASIS,
    factsKey: spec.key,
    prompt: spec.prompt,
    toText: (r) => r,
    by
  });
  return (
    <LiveAiCard
      ai={ai}
      title="Why this score"
      tag="AI + rules"
      basis={RISK_BASIS}
      fallback={{ state: "preview", illustrative: true, basis: "the score's parts, written by code", body: fundsRiskIllustrative(risk, banner) }}
    />
  );
}
