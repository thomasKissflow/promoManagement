// The work-in-progress notice for an AI feature that still needs Gemini (the copilot, the voice update) when this page has
// no key: the Kissflow Custom Agents cover the other features, these two wait for a Gemini or other LLM API key, which
// an admin can paste in AI settings.
import { Construction } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusChip } from "@/ui/StatusChip";

export function NeedsKeyNotice({ feature, fallback }: { feature: string; fallback?: string }) {
  return (
    <div role="status" className="space-y-2 rounded-panel border border-attention/40 bg-attention-soft p-3 text-sm text-attention-ink">
      <p className="flex flex-wrap items-center gap-2">
        <StatusChip tone="attention" icon={<Construction className="size-3.5" aria-hidden />}>
          Work in progress
        </StatusChip>
        <span className="font-medium">{feature} needs a Gemini or other LLM API key.</span>
      </p>
      <p>
        The other AI features run on the app&apos;s Kissflow Custom Agents and need no key. An admin can paste a key in{" "}
        <Link to="/admin/ai" className="font-medium underline">
          AI settings
        </Link>{" "}
        to switch this one on in their browser.
        {fallback !== undefined ? ` ${fallback}` : ""}
      </p>
    </div>
  );
}
