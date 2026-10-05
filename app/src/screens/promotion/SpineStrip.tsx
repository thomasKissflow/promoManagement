// The activity spine on Activity 360 (rebase T3.4, D62): the spine stages from PG Stage Map, the current one marked,
// each with what the records say about it (evidence, disputes, rounds posted, acceptance). Same marks as the lifecycle
// strip it replaces, so a stage never reads by colour alone (WCAG 1.4.1).
import { Ban, Check, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import type { StageFlag } from "@/ui/signature/geometry";
import type { SpineStageView } from "./promotion360.logic";

const FLAG_ICON: Record<StageFlag, typeof Check> = { ok: Check, warn: TriangleAlert, blocked: Ban };
const FLAG_CLASS: Record<StageFlag, string> = { ok: "text-proof", warn: "text-attention-ink", blocked: "text-critical-ink" };
const FLAG_WORD: Record<StageFlag, string> = { ok: "passed", warn: "needs attention", blocked: "blocked" };

export function SpineStrip({ steps }: { steps: SpineStageView[] }) {
  return (
    <ol className="flex w-full gap-1" aria-label="Activity spine and flags">
      {steps.map((s) => {
        const Icon = s.flag !== undefined ? FLAG_ICON[s.flag] : null;
        const sr = `${s.label}: ${s.state === "current" ? "current stage" : s.state === "future" ? "to come" : s.state}${s.flag !== undefined ? `, ${FLAG_WORD[s.flag]}` : ""}${s.note !== undefined ? ` (${s.note})` : ""}`;
        return (
          <li key={s.key} className="min-w-0 flex-1" title={s.note}>
            <span className="sr-only">{sr}</span>
            <span aria-hidden className={cn("block h-1.5 rounded-full", s.state === "done" && "bg-ink", s.state === "current" && "bg-primary", s.state === "future" && "bg-border")} />
            <span aria-hidden className={cn("mt-1.5 hidden items-center gap-1 truncate text-xs sm:flex", s.state === "future" ? "text-muted" : "text-ink", s.state === "current" && "font-semibold text-primary")}>
              {Icon !== null && s.flag !== undefined && <Icon className={cn("size-3 shrink-0", FLAG_CLASS[s.flag])} />}
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
