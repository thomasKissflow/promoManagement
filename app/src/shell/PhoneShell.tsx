import { useCallback, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { pagePath, ROLES, type NavPage, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "@/ui/ThemeToggle";
import { CommandPalette } from "./CommandPalette";
import { RehearsalStrip } from "./DataSourceSwitch";
import { DemoClockBar } from "./DemoClockBar";
import { GuideButton } from "./GuideButton";
import { PresenterMenu } from "./PresenterMenu";
import { useCommandK, usePaletteItems } from "./Shell";

/** Field merchandiser: phone-first. On a desktop screen the phone is framed and a presenter bar sits above it. */
export function PhoneShell({ role, page, children }: { role: RoleKey; page: NavPage; children: ReactNode }) {
  const { presenter } = useSession();
  const [searchOpen, setSearchOpen] = useState(false);
  const items = usePaletteItems(role);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useCommandK(openSearch);
  return (
    <div className="min-h-[var(--app-vh,100dvh)] bg-surface sm:py-6">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-control focus:bg-bg focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      {presenter && (
        <div className="mx-auto mb-4 hidden max-w-[390px] items-center gap-2 sm:flex">
          <div className="flex-1">
            <PresenterMenu role={role} tone="plain" />
          </div>
          <GuideButton />
          <ThemeToggle />
        </div>
      )}
      <div className={cn("mx-auto flex h-[var(--app-vh,100dvh)] w-full max-w-[390px] flex-col overflow-hidden bg-bg sm:rounded-[28px] sm:border sm:border-border", presenter ? "sm:h-[min(844px,calc(var(--app-vh,100dvh)-7rem))]" : "sm:h-[min(844px,calc(var(--app-vh,100dvh)-3rem))]")}>
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
          <h1 className="text-md font-semibold">{page.label}</h1>
          <span className="ms-auto text-xs text-muted">{ROLES[role].person}</span>
          {presenter && <GuideButton className="sm:hidden" />}
        </header>
        <RehearsalStrip />
        <DemoClockBar />
        <main id="main" tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto focus:outline-none">
          {children}
        </main>
        <nav aria-label="Main" className="grid shrink-0 grid-cols-5 border-t border-border bg-bg pb-[env(safe-area-inset-bottom)]">
          {ROLES[role].nav.map((pg) => (
            <NavLink key={pg.slug} to={pagePath(role, pg.slug)} className={({ isActive }) => cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-muted", isActive && "font-semibold text-primary")}>
              <pg.icon className="size-5" aria-hidden />
              {pg.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} items={items} />
    </div>
  );
}
