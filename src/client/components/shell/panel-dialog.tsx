import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { secondaryButtonClass } from '@/components/shell/form-controls';

/**
 * Where the update panel opens: a sheet from the bottom on a phone, a centred panel on a
 * desktop (DESIGN.md, Update Panel). The page behind is out of reach meanwhile, and closing
 * gives the keyboard back to what opened it.
 */
export function PanelDialog({
  labelledBy,
  describedBy,
  held,
  fromTop = false,
  onClose,
  children,
}: {
  labelledBy: string;
  /** What is asked, where the panel is a question and holds no form. */
  describedBy?: string;
  /** A save is under way: leaving now would leave its outcome untold. */
  held: boolean;
  /** Stands from the top on a desktop, so that what grows below moves nothing under the pointer. */
  fromTop?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const opened = dialog.current;
    opened?.showModal();
    // Closed, not only removed: that is what gives the keyboard back.
    return () => opened?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        event.preventDefault();
        if (!held) onClose();
      }}
      // A browser may close it without asking first, on a second Escape.
      onClose={() => {
        if (dialog.current?.open !== false) return;
        if (held) dialog.current.showModal();
        else onClose();
      }}
      className={`${fromTop ? 'mx-auto mt-[7dvh] mb-auto max-sm:mt-auto' : 'm-auto'} max-h-[86dvh] w-[min(100%-2rem,460px)] overflow-y-auto overscroll-contain scroll-pb-24 rounded-xl border border-line bg-card px-4 pt-4 text-body text-ink backdrop:bg-ink/40 max-sm:mx-0 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:border-0 max-sm:pt-[18px] max-sm:text-body-phone max-sm:shadow-[0_-8px_28px_rgba(28,38,34,.18)] motion-safe:max-sm:animate-sheet-rise`}
    >
      {children}
    </dialog>
  );
}

/** The panel's buttons, always in reach: on a short phone the fields scroll behind them. */
export const PanelActions = ({ children }: { children: ReactNode }) => (
  <div className="sticky bottom-0 -mx-4 mt-4 flex flex-wrap items-center gap-2 border-t border-rule bg-card px-4 pt-3 pb-4 max-sm:pb-[22px]">
    {children}
  </div>
);

/** Closes the panel, unless a save is under way; it stays focusable meanwhile (#26). */
export const PanelCancel = ({ held, onClose }: { held: boolean; onClose: () => void }) => (
  <button
    type="button"
    aria-disabled={held}
    onClick={() => {
      if (!held) onClose();
    }}
    className={`${secondaryButtonClass} h-[46px] flex-1 sm:h-[46px] aria-disabled:cursor-not-allowed aria-disabled:border-rule aria-disabled:text-faint aria-disabled:hover:bg-card`}
  >
    ยกเลิก
  </button>
);
