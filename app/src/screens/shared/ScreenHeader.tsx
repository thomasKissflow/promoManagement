import type { ReactNode } from "react";

/**
 * The screen's own heading under the top bar (whose h1 is the nav page): what this is, its key facts, one primary action.
 * On a phone the title takes the whole row and the actions wrap below it; from sm up they share the row while the title
 * keeps at least 16rem, so an action never squeezes the heading under itself (story-03).
 */
export function ScreenHeader({ title, meta, chips, actions }: { title: ReactNode; meta?: ReactNode; chips?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-full sm:min-w-[16rem] sm:basis-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{title}</h2>
          {chips}
        </div>
        {meta !== undefined && <p className="mt-0.5 text-sm text-muted">{meta}</p>}
      </div>
      {actions !== undefined && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
