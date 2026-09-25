import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";

const VARIANT = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "border border-border bg-bg text-ink hover:bg-surface"
} as const;

/** Navigation that looks like a Button (same shape and sizes): the one primary action that opens a record. */
export function ButtonLink({ to, variant = "secondary", icon, children, className }: { to: string; variant?: keyof typeof VARIANT; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={cn("inline-flex min-h-8 max-w-full items-center justify-center gap-2 rounded-control px-3 py-1 text-center text-base font-medium transition-colors duration-150 ease-out-quart [&_svg]:size-4", VARIANT[variant], className)}>
      {icon}
      {children}
    </Link>
  );
}
