import { formatAed } from "@/lib/format";
import { cn } from "@/lib/cn";

export function Money({ value, compact, sign, className }: { value: number; compact?: boolean; sign?: boolean; className?: string }) {
  return <span className={cn("tabular-nums", className)}>{formatAed(value, { compact, sign })}</span>;
}
