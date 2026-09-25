import type { ReactNode } from "react";
import { ErrorState } from "@/ui/ErrorState";
import { Skeleton } from "@/ui/Skeleton";

export interface Loadable<T> {
  data: T | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * One widget's loading, error and ready states. A failed read stays inside the widget, so the rest of the page
 * keeps working (spec §6); the route-level ErrorBoundary only catches render errors.
 */
export function Loaded<T>({ slice, label, skeleton, children }: { slice: Loadable<T>; label: string; skeleton?: ReactNode; children: (data: T) => ReactNode }) {
  if (slice.error !== null && slice.error !== undefined) {
    return <ErrorState compact title={`${label} could not load`} body="The rest of this page still works. Try again, or reload the page." actionLabel="Try again" onAction={slice.refetch} />;
  }
  if (slice.isPending || slice.data === undefined) {
    return (
      <div role="status" aria-label={`Loading ${label.toLowerCase()}`}>
        {skeleton ?? <Skeleton className="h-40 w-full" />}
      </div>
    );
  }
  return <>{children(slice.data)}</>;
}
