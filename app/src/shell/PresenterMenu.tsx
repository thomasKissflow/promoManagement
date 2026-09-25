import * as Menu from "@radix-ui/react-dropdown-menu";
import { useNavigate } from "react-router-dom";
import { ChevronDown, LayoutDashboard, PlugZap } from "lucide-react";
import { pagePath, ROLE_ORDER, ROLES, type RoleKey } from "@/app/roles";
import { cn } from "@/lib/cn";

/** Presenter-only role switcher (never shown to real users; master.md §6.7). */
export function PresenterMenu({ role, collapsed = false, tone = "rail" }: { role: RoleKey; collapsed?: boolean; tone?: "rail" | "plain" }) {
  const navigate = useNavigate();
  const meta = ROLES[role];
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Viewing as ${meta.person}, ${meta.label}. Switch role`}
        className={cn(
          "flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm",
          tone === "rail" ? "text-rail-ink hover:bg-rail-active" : "border border-border text-ink hover:bg-surface",
          collapsed && "justify-center"
        )}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-on-primary">
          {meta.person
            .split(" ")
            .map((w) => w[0])
            .slice(0, 2)
            .join("")}
        </span>
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-xs", tone === "rail" ? "text-rail-muted" : "text-muted")}>Viewing as</span>
            <span className="block truncate font-medium">{meta.label}</span>
          </span>
        )}
        {!collapsed && <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" align="start" sideOffset={6} className="z-50 min-w-64 rounded-panel border border-border bg-bg p-1 text-ink shadow-popover">
          <Menu.Label className="px-2 py-1.5 text-xs text-muted">Presenter · switch role</Menu.Label>
          {ROLE_ORDER.map((k) => (
            <Menu.Item key={k} onSelect={() => navigate(pagePath(k, ROLES[k].landing))} className={cn("flex cursor-pointer items-center justify-between gap-4 rounded-control px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-surface", k === role && "font-semibold")}>
              <span>{ROLES[k].label}</span>
              <span className="text-xs text-muted">{ROLES[k].person}</span>
            </Menu.Item>
          ))}
          <Menu.Separator className="my-1 h-px bg-border" />
          <Menu.Item onSelect={() => navigate("/dev/gallery")} className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-surface">
            <LayoutDashboard className="size-4" aria-hidden /> Component gallery
          </Menu.Item>
          <Menu.Item onSelect={() => navigate("/dev/kf")} className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-surface">
            <PlugZap className="size-4" aria-hidden /> Kissflow connection
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
