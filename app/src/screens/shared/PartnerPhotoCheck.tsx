// F6 on a retail partner's counter-photo (Act 3, final pass). The partner attaches a photo; the model reports whether the
// promotional display and the promoted SKUs are visible; code adds the date check (Rules). The reading is stored on the
// partner's evidence with saveAiOutput, and the claims analyst sees it beside the photo. A person still confirms the
// display (D19): an uploaded photo carries no location, so the model's reading alone never verifies it.
import { useQuery } from "@tanstack/react-query";
import { Check, TriangleAlert } from "lucide-react";
import type { DisplayObservation } from "@/ai/features";
import type { AiResult } from "@/ai/gemini";
import { useServices } from "@/services/provider";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { RulesChip } from "@/ui/signature/Chips";

export const PARTNER_PHOTO_BASIS = "the partner's photo and the promoted range; the date by rules; a person confirms the display";

export type PartnerCheck = { pending: true } | { result: AiResult<DisplayObservation> } | { error: string };

/** The partner's side: what the model sees on the photo just attached, before it is sent. */
export function PartnerPhotoReading({ storeName, check, reason, rangeTotal, inWindow }: { storeName: string; check: PartnerCheck | undefined; reason: string | null; rangeTotal: number; inWindow: boolean | null }) {
  const title = `AI photo check · ${storeName}`;
  if (check !== undefined && "pending" in check) return <AiCard title={title} tag="AI + rules" state="ready" pending basis="your photo and the promoted range" />;
  const windowChip = inWindow === null ? null : (
    <li>
      <StatusChip tone={inWindow ? "proof" : "critical"} icon={inWindow ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}>
        {inWindow ? "Taken inside the promotion window" : "Taken outside the promotion window"}
      </StatusChip>{" "}
      <RulesChip label="Date by rules" />
    </li>
  );
  if (check !== undefined && "result" in check) {
    const o = check.result.value;
    return (
      <AiCard
        title={title}
        tag="AI + rules"
        state="ready"
        model={check.result.usage.model}
        basis="your photo and the promoted range; the date by rules"
        footerExtra={<span className="tabular-nums">{(check.result.usage.inputTokens + check.result.usage.outputTokens).toLocaleString("en-US")} tokens</span>}
      >
        <div className="space-y-2">
          <ul aria-label="What the model sees" className="flex flex-wrap items-center gap-1.5">
            <li>
              <StatusChip tone={o.displayPresent ? "proof" : "critical"} icon={o.displayPresent ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}>
                {o.displayPresent ? "Display present" : "No promotional display seen"}
              </StatusChip>
            </li>
            {rangeTotal > 0 && (
              <li>
                <StatusChip>
                  {o.skusSeen.length} of {rangeTotal} promoted SKUs visible
                </StatusChip>
              </li>
            )}
            {windowChip}
          </ul>
          {o.note !== "" && <p>{o.note}</p>}
          <p className="text-xs text-muted">This reading goes with your photo. Crescent Bay&apos;s claims analyst confirms the display before the deduction changes.</p>
        </div>
      </AiCard>
    );
  }
  const offReason = check !== undefined && "error" in check ? `the model call failed (${check.error.replace(/\.$/, "")})` : (reason ?? "no photo read yet");
  return (
    <AiCard title={title} tag="AI + rules" state="preview" offReason={offReason}>
      <div className="space-y-2">
        {windowChip !== null && <ul className="flex flex-wrap items-center gap-1.5">{windowChip}</ul>}
        <p>Your photo goes to Crescent Bay&apos;s claims analyst, who checks the display by eye.</p>
      </div>
    </AiCard>
  );
}

/** The analyst's side: the reading stored with the partner's photo, if the model read it when it was attached. */
export function StoredPhotoCheck({ evidenceId }: { evidenceId: string }) {
  const s = useServices();
  const q = useQuery({
    queryKey: ["learning", "aiOutputs", "live", "evidence", evidenceId, "photo_check_note"],
    queryFn: () => s.learning.aiOutputs({ recordRef: { kind: "evidence", id: evidenceId }, kind: "photo_check_note" })
  });
  const o = (q.data ?? []).slice().sort((a, b) => b.generatedAt.localeCompare(a.generatedAt) || b.id.localeCompare(a.id))[0] ?? null;
  if (q.isPending) return <AiCard title="AI photo check" tag="AI + rules" state="ready" pending basis="the stored reading" />;
  if (o === null) {
    return (
      <AiCard title="AI photo check" tag="AI + rules" state="preview" offReason="no AI reading was stored with this photo (the model reads it when the partner attaches it; the image stays with the partner in this POC)" />
    );
  }
  const tokens = o.live === undefined ? null : o.live.inputTokens + o.live.outputTokens;
  return (
    <AiCard
      title="AI photo check"
      tag={o.tag}
      state={o.state === "stale" ? "stale" : "ready"}
      model={o.model}
      basis={o.basis}
      generatedAt={o.generatedAt}
      footerExtra={tokens !== null ? <span className="tabular-nums">{tokens.toLocaleString("en-US")} tokens</span> : undefined}
    >
      <p>{o.text}</p>
      <p className="mt-1 text-xs text-muted">Read when the partner attached the photo. It carries no location, so you confirm the display below.</p>
    </AiCard>
  );
}
