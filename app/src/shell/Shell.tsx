import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { pagePath, ROLE_ORDER, ROLES, type NavPage, type RoleKey } from "@/app/roles";
import { useSession } from "@/app/session";
import { cn } from "@/lib/cn";
import { usePersistentFlag } from "@/lib/storage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { AskPanel } from "./AskPanel";
import { CommandPalette } from "./CommandPalette";
import { DemoClockBar } from "./DemoClockBar";
import { useGuided } from "./GuidedDemo";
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
  const [pinned, setPinned] = usePersistentFlag("pg.rail.pinned", false);
  const [askOpen, setAskOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const items = usePaletteItems(role);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useCommandK(openSearch);
  // While the presenter's full guide is docked beside a screen narrower than 1600px, the rail folds so the page keeps its width.
  const foldRail = useGuided()?.foldRail === true;
  // Unpinned (the default), the rail rests as icons and opens over the page while the pointer is on it or a key moves
  // focus into it; pinned, it stays open beside the page. Narrow screens keep the icons (no hover on touch).
  const overlay = !narrow && (!pinned || foldRail);
  const peek = useRailPeek(overlay);
  const collapsed = narrow || (overlay && !peek.open);
  return (
    <div className="flex h-[var(--app-vh,100dvh)] overflow-hidden bg-canvas">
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
      <div ref={peek.ref} className={cn("relative z-30 shrink-0", overlay && "w-16")} {...peek.handlers}>
        <div className={cn("h-full", overlay && "absolute inset-y-0 start-0", overlay && peek.open && "shadow-popover")}>
          <Rail role={role} collapsed={collapsed} pinned={pinned && !foldRail} canPin={!narrow && !foldRail} onPin={() => setPinned(!pinned)} />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar meta={ROLES[role]} page={page} askOpen={askOpen} onToggleAsk={() => setAskOpen(!askOpen)} onOpenSearch={openSearch} />
        <DemoClockBar />
        <main id="main" tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto focus:outline-none">
          {children}
        </main>
      </div>
      {askOpen && !narrow && <AskPanel onClose={() => setAskOpen(false)} />}
      <Dialog.Root open={askOpen && narrow} onOpenChange={(v) => setAskOpen(v)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              document.getElementById("ask-trigger")?.focus();
            }}
            className="fixed inset-y-0 right-0 z-50 outline-none"
          >
            <Dialog.Title className="sr-only">Ask</Dialog.Title>
            <AskPanel modal onClose={() => setAskOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} items={items} />
    </div>
  );
}

const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 220;

/**
 * The rail's hover-to-open: a short delay each way so passing the pointer over it does not flicker it open, keyboard
 * focus (focus-visible only, so a mouse click does not hold it open) opens it, and it stays open while one of its own
 * menus (the presenter menu) is open.
 */
function useRailPeek(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const hovered = useRef(false);
  // After a page is picked the rail closes and stays closed until the pointer leaves and comes back.
  const picked = useRef(false);
  const later = (fn: () => void, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(fn, ms);
  };
  const menuOpen = () => (ref.current?.querySelector('[aria-expanded="true"]') ?? null) !== null;
  useEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);
  // A menu closing while the pointer is elsewhere closes the rail too.
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !open || el === null) return;
    const obs = new MutationObserver(() => {
      if (!hovered.current && !menuOpen() && !el.contains(document.activeElement)) later(() => setOpen(false), CLOSE_DELAY_MS);
    });
    obs.observe(el, { attributes: true, subtree: true, attributeFilter: ["aria-expanded"] });
    return () => obs.disconnect();
  }, [enabled, open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const handlers = enabled
    ? {
        onMouseEnter: () => {
          hovered.current = true;
          if (!picked.current) later(() => setOpen(true), OPEN_DELAY_MS);
        },
        onClick: (e: MouseEvent) => {
          if ((e.target as HTMLElement).closest("a") === null) return;
          picked.current = true;
          window.clearTimeout(timer.current);
          setOpen(false);
        },
        onMouseLeave: () => {
          hovered.current = false;
          picked.current = false;
          if (menuOpen()) return;
          later(() => setOpen(false), CLOSE_DELAY_MS);
        },
        onFocus: (e: FocusEvent) => {
          if ((e.target as HTMLElement).matches(":focus-visible")) {
            window.clearTimeout(timer.current);
            setOpen(true);
          }
        },
        onBlur: (e: FocusEvent) => {
          if (!hovered.current && !ref.current?.contains(e.relatedTarget as Node | null)) later(() => setOpen(false), CLOSE_DELAY_MS);
        }
      }
    : {};
  return { ref, open: enabled && open, handlers };
}
