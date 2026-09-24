import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { readStored, writeStored } from "@/lib/storage";
import type { RoleKey } from "./roles";
import { initialRole, presenterMode } from "./session.logic";

const ROLE_KEY = "pg.role";

interface Session {
  role: RoleKey;
  setRole: (r: RoleKey) => void;
  presenter: boolean;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<RoleKey>(() => initialRole(window.location.search, readStored(ROLE_KEY)));
  const presenter = useMemo(() => presenterMode(window.self !== window.top, window.location.search), []);
  const setRole = useCallback((r: RoleKey) => {
    setRoleState(r);
    writeStored(ROLE_KEY, r);
  }, []);
  const value = useMemo(() => ({ role, setRole, presenter }), [role, setRole, presenter]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (s === null) throw new Error("useSession must be used inside <SessionProvider>");
  return s;
}
