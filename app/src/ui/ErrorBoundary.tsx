import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkLoadError } from "@/lib/errors";
import { Button } from "./Button";
import { ErrorState } from "./ErrorState";

type Fallback = (error: unknown, reset: () => void) => ReactNode;

/** Route-level fallback: a failed chunk load offers a reload; anything else offers a retry and a reload. */
export function RouteErrorState({ error, reset }: { error: unknown; reset: () => void }) {
  const reload = () => window.location.reload();
  if (isChunkLoadError(error)) return <ErrorState title="A newer version of this page is available" body="The app was updated while it was open, so this screen could not load. Reload to get the latest version." onAction={reload} />;
  return (
    <ErrorState
      title="This page hit a problem"
      body="Nothing you saved is lost. Try again, or reload the page. If it keeps happening, switch role and come back."
      onAction={reload}
      secondary={
        <Button variant="ghost" onClick={reset}>
          Try again
        </Button>
      }
    />
  );
}

/** Catches render errors below it. `resetKey` (e.g. the route) clears the error when it changes. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; fallback?: Fallback }, { error: unknown; key: string | undefined }> {
  state: { error: unknown; key: string | undefined } = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown error") };
  }

  static getDerivedStateFromProps(props: { resetKey?: string }, state: { error: unknown; key: string | undefined }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Screen error", error, info.componentStack);
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error === null) return this.props.children;
    const fallback = this.props.fallback ?? ((error: unknown, reset: () => void) => <RouteErrorState error={error} reset={reset} />);
    return <div className="p-6">{fallback(this.state.error, this.reset)}</div>;
  }
}
