import { useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyThemePref, nextThemePref, readThemePref, type ThemePref } from "@/app/theme";
import { cn } from "@/lib/cn";

const ICON = { light: Sun, dark: Moon, system: Monitor } as const;
const LABEL: Record<ThemePref, string> = { light: "Light", dark: "Dark", system: "System" };

export function ThemeToggle({ variant = "plain", className }: { variant?: "rail" | "plain"; className?: string }) {
  const [pref, setPref] = useState<ThemePref>(readThemePref);
  const Icon = ICON[pref];
  return (
    <button
      type="button"
      onClick={() => {
        const next = nextThemePref(pref);
        applyThemePref(next);
        setPref(next);
      }}
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[nextThemePref(pref)]}`}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-control px-2 text-sm",
        variant === "rail" ? "text-rail-muted hover:bg-rail-active hover:text-rail-ink" : "border border-border text-ink hover:bg-surface",
        className
      )}
    >
      <Icon className="size-4" aria-hidden />
      <span>{LABEL[pref]}</span>
    </button>
  );
}
