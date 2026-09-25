import * as Tooltip from "@radix-ui/react-tooltip";
import { lazy, Suspense, useEffect, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { GuidedFrame } from "@/shell/GuidedDemo";
import { PhoneShell } from "@/shell/PhoneShell";
import { NotFound } from "@/shell/NotFound";
import { PagePlaceholder } from "@/shell/PagePlaceholder";
import { RecordPlaceholder } from "@/shell/RecordPlaceholder";
import { Shell } from "@/shell/Shell";
import { ServicesProvider } from "@/services/provider";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { PageSkeleton } from "@/ui/Skeleton";
import { DEV_PATHS, PAGES, RECORD_PAGES } from "./pages";
import { findPage, isRoleKey, pagePath, ROLES } from "./roles";
import { SessionProvider, useSession } from "./session";

const Gallery = lazy(() => import("@/dev/Gallery"));
const Throw = lazy(() => import("@/dev/Throw"));
const DataPage = lazy(() => import("@/dev/DataPage"));
const KfDiagPage = lazy(() => import("@/dev/KfDiagPage"));
const DEV_SCREENS: Record<(typeof DEV_PATHS)[number], LazyExoticComponent<ComponentType>> = { "/dev/gallery": Gallery, "/dev/data": DataPage, "/dev/throw": Throw, "/dev/kf": KfDiagPage };

function Home() {
  const { role } = useSession();
  return <Navigate to={pagePath(role, ROLES[role].landing)} replace />;
}

/** Dev screens get the same error boundary and loading state as product screens. */
function DevRoute({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** Dev routes exist for the presenter only; a real user hitting them directly sees a normal 404. */
function PresenterOnly({ children }: { children: ReactNode }) {
  const { presenter } = useSession();
  return presenter ? <>{children}</> : <NotFound />;
}

function RoleRoute() {
  const params = useParams();
  const location = useLocation();
  const { role, setRole } = useSession();
  const roleParam = params.role;
  useEffect(() => {
    if (isRoleKey(roleParam) && roleParam !== role) setRole(roleParam);
  }, [roleParam, role, setRole]);
  if (!isRoleKey(roleParam)) return <NotFound />;
  const page = findPage(roleParam, params.page ?? "");
  if (page === undefined) return <Navigate to={pagePath(roleParam, ROLES[roleParam].landing)} replace />;
  const key = `${roleParam}/${page.slug}`;
  const recordId = params.id;
  let content: ReactNode;
  if (recordId !== undefined) {
    const RecordScreen = RECORD_PAGES[key];
    content = RecordScreen !== undefined ? <RecordScreen id={recordId} /> : <RecordPlaceholder role={roleParam} page={page} id={recordId} />;
  } else {
    const Screen = PAGES[key];
    content = Screen !== undefined ? <Screen /> : <PagePlaceholder role={roleParam} page={page} />;
  }
  const body = (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageSkeleton />}>{content}</Suspense>
    </ErrorBoundary>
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
      <ServicesProvider>
        <Tooltip.Provider delayDuration={300}>
          <HashRouter>
            <GuidedFrame>
              <Routes>
                <Route path="/" element={<Home />} />
                {DEV_PATHS.map((path) => {
                  const Screen = DEV_SCREENS[path];
                  return <Route key={path} path={path} element={<PresenterOnly><DevRoute><Screen /></DevRoute></PresenterOnly>} />;
                })}
                <Route path="/:role/:page" element={<RoleRoute />} />
                <Route path="/:role/:page/:id" element={<RoleRoute />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </GuidedFrame>
          </HashRouter>
        </Tooltip.Provider>
      </ServicesProvider>
    </SessionProvider>
  );
}
