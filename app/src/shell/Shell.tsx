import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { pagePath, ROLE_ORDER, ROLES, type NavPage, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { usePersistentFlag } from "@/lib/storage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { AskPanel } from "./AskPanel";
import { CommandPalette } from "./CommandPalette";
import type { PaletteItem } from "./palette";
import { Rail } from "./Rail";
import { TopBar } from "./TopBar";

export function usePaletteItems(role: RoleKey): PaletteItem[] {
  const navigate = useNavigate();
  const { presenter } = useSession();
  return useMemo(() => {
    const pages: PaletteItem[] = ROLES[role].nav.map((pg) => ({ id: `page-${pg.slug}`, label: pg.label, group: "Pages", run: () => navigate(pagePath(role, pg.slug)) }));
    if (!presenter) return pages;
    const roles: PaletteItem[] = ROLE_ORDER.filter((k) => k !== role).map((k) => ({ id: `role-${k}`, label: `View as ${ROLES[k].label}`, hint: ROLES[k].person, group: "Roles", run: () => navigate(pagePath(k, ROLES[k].landing)) }));
    return [...pages, ...roles, { id: "dev-gallery", label: "Component gallery", group: "Developer", run: () => navigate("/dev/gallery") }];
  }, [role, presenter, navigate]);
}

export function useCommandK(open: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}

export function Shell({ role, page, children }: { role: RoleKey; page: NavPage; children: ReactNode }) {
  const narrow = useMediaQuery("(max-width: 767px)");
  const [collapsedPref, setCollapsedPref] = usePersistentFlag("pg.rail.collapsed", false);
  const [askOpen, setAskOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const items = usePaletteItems(role);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useCommandK(openSearch);
  const collapsed = narrow || collapsedPref;
  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-control focus:bg-bg focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Rail role={role} collapsed={collapsed} onToggle={() => setCollapsedPref(!collapsedPref)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar meta={ROLES[role]} page={page} askOpen={askOpen} onToggleAsk={() => setAskOpen(!askOpen)} onOpenSearch={openSearch} />
        <main id="main" className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
      {askOpen && !narrow && <AskPanel onClose={() => setAskOpen(false)} />}
      {askOpen && narrow && (
        <div className="fixed inset-0 z-40 flex justify-end bg-ink/30" onClick={() => setAskOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="h-full">
            <AskPanel onClose={() => setAskOpen(false)} />
          </div>
        </div>
      )}
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} items={items} />
    </div>
  );
}
