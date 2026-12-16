import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * Where the update panel opens: a sheet from the bottom on a phone, a centred panel on a
 * desktop until there is a map for it to stand under (DESIGN.md, Update Panel). The page
 * behind is out of reach meanwhile, and closing gives the keyboard back to what opened it.
 */
export function PanelDialog({
  labelledBy,
  held,
  onClose,
  children,
}: {
  labelledBy: string;
  /** A save is under way: leaving now would leave its outcome untold. */
  held: boolean;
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
      className="m-auto max-h-[86dvh] w-[min(100%-2rem,460px)] overflow-y-auto overscroll-contain scroll-pb-24 rounded-xl border border-line bg-card px-4 pt-4 text-body text-ink backdrop:bg-ink/40 max-sm:mx-0 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:border-0 max-sm:pt-[18px] max-sm:text-body-phone max-sm:shadow-[0_-8px_28px_rgba(28,38,34,.18)] motion-safe:max-sm:animate-sheet-rise"
    >
      {children}
    </dialog>
  );
}
