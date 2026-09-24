import * as Popover from "@radix-ui/react-popover";
import { Bot } from "lucide-react";
import { StatusChip } from "@/ui/StatusChip";

/** Honest placeholder: agents run on demo data from plan 2F and live against Kissflow in Phase 8. */
export function AgentsIndicator() {
  return (
    <Popover.Root>
      <Popover.Trigger className="inline-flex h-7 items-center gap-1.5 rounded-control border border-border px-2 text-sm hover:bg-surface" aria-label="Agents: preview">
        <Bot className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">Agents</span>
        <StatusChip tone="neutral" className="hidden sm:inline-flex">Preview</StatusChip>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} aria-label="Agents" className="z-50 w-80 rounded-panel border border-border bg-bg p-3 text-sm text-ink shadow-popover">
          <p className="font-medium">Eight agents, not running yet</p>
          <p className="mt-1 text-muted">Their rules run on demo data in plan 2F and against Kissflow in Phase 8. Every action they take will appear here with its reason, confidence and an undo.</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
