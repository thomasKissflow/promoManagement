import * as Tooltip from "@radix-ui/react-tooltip";
import { lazy, Suspense, useEffect } from "react";
import { HashRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { PhoneShell } from "@/shell/PhoneShell";
import { NotFound } from "@/shell/NotFound";
import { PagePlaceholder } from "@/shell/PagePlaceholder";
import { Shell } from "@/shell/Shell";
import { PageSkeleton } from "@/ui/Skeleton";
import { PAGES } from "./pages";
import { findPage, isRoleKey, pagePath, ROLES } from "./roles";
import { SessionProvider, useSession } from "./session";

const Gallery = lazy(() => import("@/dev/Gallery"));

function Home() {
  const { role } = useSession();
  return <Navigate to={pagePath(role, ROLES[role].landing)} replace />;
}

function RoleRoute() {
  const params = useParams();
  const { role, setRole } = useSession();
  const roleParam = params.role;
  useEffect(() => {
    if (isRoleKey(roleParam) && roleParam !== role) setRole(roleParam);
  }, [roleParam, role, setRole]);
  if (!isRoleKey(roleParam)) return <NotFound />;
  const page = findPage(roleParam, params.page ?? "");
  if (page === undefined) return <Navigate to={pagePath(roleParam, ROLES[roleParam].landing)} replace />;
  const Screen = PAGES[`${roleParam}/${page.slug}`];
  const body =
    Screen !== undefined ? (
      <Suspense fallback={<PageSkeleton />}>
        <Screen />
      </Suspense>
    ) : (
      <PagePlaceholder role={roleParam} page={page} />
    );
  return ROLES[roleParam].device === "phone" ? (
    <PhoneShell role={roleParam} page={page}>
      {body}
    </PhoneShell>
  ) : (
    <Shell role={roleParam} page={page}>
      {body}
    </Shell>
  );
}

export function App() {
  return (
    <SessionProvider>
      <Tooltip.Provider delayDuration={300}>
        <HashRouter>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route
              path="/dev/gallery"
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <Gallery />
                </Suspense>
              }
            />
            <Route path="/:role/:page" element={<RoleRoute />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </HashRouter>
      </Tooltip.Provider>
    </SessionProvider>
  );
}
