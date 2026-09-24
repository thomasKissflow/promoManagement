import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Tone = "neutral" | "proof" | "attention" | "critical" | "ai" | "primary";

const TONE: Record<Tone, string> = {
  neutral: "border-border bg-surface text-ink",
  proof: "border-proof/25 bg-proof-soft text-proof",
  attention: "border-attention/40 bg-attention-soft text-attention-ink",
  critical: "border-critical/25 bg-critical-soft text-critical-ink",
  ai: "border-ai-border bg-ai-soft text-ai",
  primary: "border-primary/25 bg-primary-soft text-primary"
};

/** A status label. Always carries text: colour is never the only signal (WCAG 1.4.1). */
export function StatusChip({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-[4px] border px-1.5 text-xs font-medium [&_svg]:size-3", TONE[tone], className)}>
      {icon}
      {children}
    </span>
  );
}
