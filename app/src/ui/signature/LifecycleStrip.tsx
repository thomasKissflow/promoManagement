import { Ban, Check, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { lifecycleView, type StageFlag, type StageKey } from "./geometry";

const FLAG_ICON: Record<StageFlag, typeof Check> = { ok: Check, warn: TriangleAlert, blocked: Ban };
const FLAG_CLASS: Record<StageFlag, string> = { ok: "text-proof", warn: "text-attention-ink", blocked: "text-critical-ink" };
const FLAG_WORD: Record<StageFlag, string> = { ok: "passed", warn: "needs attention", blocked: "blocked" };

export function LifecycleStrip({ current, flags, compact = false }: { current: StageKey; flags?: Partial<Record<StageKey, { flag: StageFlag; note?: string }>>; compact?: boolean }) {
  const stages = lifecycleView(current, flags);
  return (
    <ol className="flex w-full gap-1" aria-label="Promotion lifecycle">
      {stages.map((s) => {
        const Icon = s.flag !== undefined ? FLAG_ICON[s.flag] : null;
        const sr = `${s.label}: ${s.status === "current" ? "current stage" : s.status}${s.flag !== undefined ? `, ${FLAG_WORD[s.flag]}` : ""}${s.note !== undefined ? ` (${s.note})` : ""}`;
        return (
          <li key={s.key} className="min-w-0 flex-1" title={s.note}>
            <span className="sr-only">{sr}</span>
            <span aria-hidden className={cn("block h-1.5 rounded-full", s.status === "done" && "bg-ink", s.status === "current" && "bg-primary", s.status === "future" && "bg-border")} />
            {!compact && (
              <span aria-hidden className={cn("mt-1.5 flex items-center gap-1 truncate text-xs", s.status === "future" ? "text-muted" : "text-ink", s.status === "current" && "font-semibold text-primary")}>
                {Icon !== null && s.flag !== undefined && <Icon className={cn("size-3 shrink-0", FLAG_CLASS[s.flag])} />}
                {s.label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
