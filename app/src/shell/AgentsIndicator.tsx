import * as Popover from "@radix-ui/react-popover";
import { Bot } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { StatusChip } from "@/ui/StatusChip";
import { useDataSourceLabel } from "@/services/hooks";

/** The agents run their rules through the services (2F): Run now in the Agent console and the presenter's run all, on whichever data is loaded, demo or Kissflow. */
export function AgentsIndicator() {
  const dataSource = useDataSourceLabel();
  const { role, presenter } = useSession();
  const navigate = useNavigate();
  const canOpen = role === "admin" || presenter;
  return (
    <Popover.Root>
      <Popover.Trigger className="inline-flex h-7 items-center gap-1.5 rounded-control border border-border px-2 text-sm hover:bg-surface" aria-label={`Agents: on ${dataSource.toLowerCase()}`}>
        <Bot className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">Agents</span>
        <StatusChip tone="neutral" className="hidden sm:inline-flex">{dataSource}</StatusChip>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} aria-label="Agents" className="z-50 w-80 rounded-panel border border-border bg-bg p-3 text-sm text-ink shadow-popover">
          <p className="font-medium">Eight agents, on {dataSource.toLowerCase()}</p>
          <p className="mt-1 text-muted">Their rules run through the same services as the screens, on the data loaded here, when the Agent console or the presenter runs them. Every action is an Agent Run with its reason, the policy at the time and, where one exists, an undo.</p>
          {canOpen && (
            <Popover.Close asChild>
              <button type="button" onClick={() => navigate(pagePath("admin", "agents"))} className="mt-2 text-primary hover:underline">
                Open the Agent console
              </button>
            </Popover.Close>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
