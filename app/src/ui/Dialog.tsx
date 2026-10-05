import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A modal for create and edit forms ("create in a dialog, then return", design v2 §5). Radix traps focus, closes on
 * Escape and returns focus to the control that opened it. On a phone it fills the width and scrolls inside.
 */
export function Dialog({
  open, onOpenChange, title, description, children, footer, wide = false
}: { open: boolean; onOpenChange: (open: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-ink/30" />
        <D.Content
          aria-describedby={description === undefined ? undefined : "dialog-description"}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[min(88dvh,820px)] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-panel border border-border bg-bg shadow-popover outline-none",
            wide ? "sm:w-[min(880px,calc(100vw-48px))]" : "sm:w-[min(600px,calc(100vw-48px))]"
          )}
        >
          <header className="flex items-start gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <D.Title className="text-md font-semibold">{title}</D.Title>
              {description !== undefined && (
                <D.Description id="dialog-description" className="mt-0.5 text-sm text-muted">
                  {description}
                </D.Description>
              )}
            </div>
            <D.Close className="grid size-8 shrink-0 place-items-center rounded-control text-muted hover:bg-surface hover:text-ink" aria-label="Close">
              <X className="size-4" aria-hidden />
            </D.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
          {footer !== undefined && <footer className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">{footer}</footer>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
