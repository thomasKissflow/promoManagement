import { Search } from "lucide-react";
import type { NavPage, RoleMeta } from "@/app/roles";
import { cn } from "@/lib/cn";
import { StatusChip } from "@/ui/StatusChip";
import { AgentsIndicator } from "./AgentsIndicator";
import { RehearsalChip } from "./DataSourceSwitch";
import { GuideButton } from "./GuideButton";
import { NoticesIndicator } from "./NoticesIndicator";

export function TopBar({ meta, page, askOpen, onToggleAsk, onOpenSearch }: { meta: RoleMeta; page: NavPage; askOpen: boolean; onToggleAsk: () => void; onOpenSearch: () => void }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-bg px-4">
      <h1 className="min-w-0 truncate text-md font-semibold">{page.label}</h1>
      {meta.side === "external" && <StatusChip tone="neutral" className="hidden md:inline-flex">External · {meta.org}</StatusChip>}
      <RehearsalChip className="shrink-0" shortOnPhone />
      <div className="ml-auto flex items-center gap-2">
        <GuideButton />
        <button type="button" onClick={onOpenSearch} aria-keyshortcuts="Meta+K Control+K" className="inline-flex h-7 items-center gap-2 rounded-control border border-border px-2 text-sm text-muted hover:bg-surface">
          <Search className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Search</span>
          <span className="sr-only sm:hidden">Search</span>
          <kbd className="hidden rounded-[4px] border border-border px-1 font-mono text-[11px] sm:inline">⌘K</kbd>
        </button>
        <NoticesIndicator />
        <AgentsIndicator />
        <button id="ask-trigger" type="button" onClick={onToggleAsk} aria-pressed={askOpen} className={cn("inline-flex h-7 items-center gap-1.5 rounded-control border border-ai-border px-2.5 text-sm font-medium text-ai hover:bg-ai-soft", askOpen && "bg-ai-soft")}>
          Ask
        </button>
      </div>
    </header>
  );
}
