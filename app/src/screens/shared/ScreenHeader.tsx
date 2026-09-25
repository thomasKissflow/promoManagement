import type { ReactNode } from "react";

/** The screen's own heading under the top bar (whose h1 is the nav page): what this is, its key facts, one primary action. */
export function ScreenHeader({ title, meta, chips, actions }: { title: ReactNode; meta?: ReactNode; chips?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          {chips}
        </div>
        {meta !== undefined && <p className="mt-0.5 text-sm text-muted">{meta}</p>}
      </div>
      {actions !== undefined && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
