import { useState, type ReactNode } from "react";
import { Ban, Check, ChevronDown, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatAed, formatPct } from "@/lib/format";
import { confidenceTone, type CheckState } from "./geometry";

const ICON: Record<CheckState, typeof Check> = { pass: Check, warn: TriangleAlert, fail: Ban };
const COLOR: Record<CheckState, string> = { pass: "text-proof", warn: "text-attention-ink", fail: "text-critical-ink" };
const BAR: Record<"proof" | "attention" | "critical", string> = { proof: "bg-proof", attention: "bg-attention", critical: "bg-critical" };
const CHECK_LABEL = { plan: "Plan", evidence: "Evidence", erp: "ERP invoice" } as const;

export interface MatchRowProps {
  reference: string;
  description: string;
  amount: number;
  checks: { plan: CheckState; evidence: CheckState; erp: CheckState };
  /** Computed by code (AI-CATALOGUE F8), never by the model. */
  confidence: number;
  decision?: ReactNode;
  explanation?: ReactNode;
  defaultOpen?: boolean;
}

export function MatchRow({ reference, description, amount, checks, confidence, decision, explanation, defaultOpen = false }: MatchRowProps) {
  const [open, setOpen] = useState(defaultOpen);
  const tone = confidenceTone(confidence);
  return (
    <div className="border-b border-border last:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="grid w-full grid-cols-[6.5rem_minmax(0,1fr)_auto_7rem_7rem_1.25rem] items-center gap-3 py-2.5 text-left hover:bg-surface">
        <span className="font-mono text-xs text-muted">{reference}</span>
        <span className="truncate">{description}</span>
        <span className="flex items-center gap-1.5">
          {(Object.keys(CHECK_LABEL) as Array<keyof typeof CHECK_LABEL>).map((k) => {
            const Icon = ICON[checks[k]];
            return (
              <span key={k} title={`${CHECK_LABEL[k]}: ${checks[k]}`} className={cn("inline-flex", COLOR[checks[k]])}>
                <Icon className="size-3.5" aria-hidden />
                <span className="sr-only">
                  {CHECK_LABEL[k]}: {checks[k]}
                </span>
              </span>
            );
          })}
        </span>
        <span className="flex items-center gap-2">
          <span className="w-9 text-right text-sm tabular-nums">{formatPct(confidence)}</span>
          <span className="h-1 flex-1 rounded-full bg-surface" aria-hidden>
            <span className={cn("block h-1 rounded-full", BAR[tone])} style={{ width: `${Math.round(confidence * 100)}%` }} />
          </span>
        </span>
        <span className="text-right tabular-nums">{formatAed(amount)}</span>
        <ChevronDown className={cn("size-4 text-muted transition-transform duration-150", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-2 pb-3 pl-[7.25rem] pr-8">
          {decision}
          {explanation}
        </div>
      )}
    </div>
  );
}
