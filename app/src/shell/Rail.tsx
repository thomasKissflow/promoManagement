import { NavLink } from "react-router-dom";
import { Pin, PinOff } from "lucide-react";
import { pagePath, ROLES, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { KissflowLogo } from "@/ui/KissflowLogo";
import { ThemeToggle } from "@/ui/ThemeToggle";
import { PresenterMenu } from "./PresenterMenu";

export function Rail({ role, collapsed, pinned, canPin, onPin }: { role: RoleKey; collapsed: boolean; pinned: boolean; canPin: boolean; onPin: () => void }) {
  const meta = ROLES[role];
  const { presenter } = useSession();
  return (
    <nav aria-label="Main" className={cn("rail flex h-full shrink-0 flex-col overflow-hidden bg-rail text-rail-ink transition-[width] duration-200 ease-out-quart motion-reduce:transition-none", collapsed ? "w-16" : "w-58")}>
      <div className={cn("flex items-center gap-3 border-b border-rail-active px-4 py-4", collapsed && "justify-center px-0")}>
        <KissflowLogo width={collapsed ? 30 : 40} className="shrink-0 text-rail-ink" />
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold">Promotion Governance</div>
            <div className="truncate text-xs text-rail-muted">Crescent Bay Distribution</div>
          </div>
        )}
      </div>
      <ul className="relative flex-1 space-y-0.5 overflow-y-auto p-2">
        {meta.nav.map((pg) => (
          <li key={pg.slug}>
            <NavLink
              to={pagePath(role, pg.slug)}
              title={collapsed ? pg.label : undefined}
              className={({ isActive }) =>
                cn("flex h-9 items-center gap-3 rounded-control px-3 text-sm text-rail-muted transition-colors duration-150 hover:bg-rail-active hover:text-rail-ink", isActive && "bg-rail-active font-medium text-rail-ink", collapsed && "justify-center px-0")
              }
            >
              {({ isActive }) => (
                <>
                  <pg.icon className={cn("size-4 shrink-0", isActive && "text-rail-accent")} aria-hidden />
                  {collapsed ? <span className="sr-only">{pg.label}</span> : <span className="truncate">{pg.label}</span>}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="space-y-1 border-t border-rail-active p-2">
        {presenter ? (
          <PresenterMenu role={role} collapsed={collapsed} />
        ) : (
          !collapsed && (
            <div className="px-2 py-1.5 text-sm">
              <div className="truncate font-medium">{meta.person}</div>
              <div className="truncate text-xs text-rail-muted">{meta.label}</div>
            </div>
          )
        )}
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <ThemeToggle variant="rail" className={cn(collapsed && "[&_span]:sr-only")} />
          {canPin && !collapsed && (
            <button
              type="button"
              onClick={onPin}
              aria-pressed={pinned}
              aria-label={pinned ? "Unpin navigation: hide it when not in use" : "Pin navigation open"}
              title={pinned ? "Unpin: hide when not in use" : "Pin open"}
              className="ms-auto inline-flex size-8 items-center justify-center rounded-control text-rail-muted hover:bg-rail-active hover:text-rail-ink"
            >
              {pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />}
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}
