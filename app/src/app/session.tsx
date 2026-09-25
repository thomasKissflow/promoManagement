import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { readStored, writeStored } from "@/lib/storage";
import type { RoleKey } from "./roles";
import { initialRole, isPresenterChord, presenterMode, PRESENTER_KEY, probeDecides } from "./session.logic";

const ROLE_KEY = "pg.role";

interface Session {
  role: RoleKey;
  setRole: (r: RoleKey) => void;
  presenter: boolean;
}

const Ctx = createContext<Session | null>(null);

function inIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<RoleKey>(() => initialRole(window.location.search, readStored(ROLE_KEY)));
  const [presenter, setPresenter] = useState(() => presenterMode(inIframe(), window.location.search, readStored(PRESENTER_KEY)));
  const setRole = useCallback((r: RoleKey) => {
    setRoleState(r);
    writeStored(ROLE_KEY, r);
  }, []);
  // Inside Kissflow: the builder/developer session answers kf.app.getRoles(), a real user's published page does not.
  useEffect(() => {
    if (!probeDecides(inIframe(), window.location.search, readStored(PRESENTER_KEY))) return;
    let live = true;
    import("@/services/kissflow/sdkInit")
      .then((m) => m.isDevRuntime())
      .then((dev) => {
        if (live && dev) setPresenter(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  // The presenter's own toggle, kept in this browser: a way in if the probe cannot tell inside Kissflow.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPresenterChord(e)) return;
      e.preventDefault();
      setPresenter((on) => {
        writeStored(PRESENTER_KEY, on ? "0" : "1");
        return !on;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const value = useMemo(() => ({ role, setRole, presenter }), [role, setRole, presenter]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (s === null) throw new Error("useSession must be used inside <SessionProvider>");
  return s;
}
