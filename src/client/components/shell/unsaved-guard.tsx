import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { sessionQueryOptions, showsSyntheticDataLabel } from '@/features/session/queries';
import { irreversibleButtonClass } from './form-controls';
import { PanelActions, PanelDialog } from './panel-dialog';
import { SyntheticDataLabel } from './synthetic-data-label';

/** What is known of whether the form was saved: a save that got no answer may have happened. */
export type SaveSoFar = 'not_saved' | 'saving' | 'unsure';

/** What leaving means then, and the word for it (Product Owner, 2026-12-24). */
const LEAVING: Record<SaveSoFar, { lost: string; leave: string }> = {
  not_saved: { lost: 'ข้อมูลที่กรอกไว้ยังไม่ได้บันทึกและจะหายไป', leave: 'ออกโดยไม่บันทึก' },
  saving: {
    lost: 'กำลังบันทึกอยู่ รอสักครู่เพื่อดูว่าบันทึกสำเร็จหรือไม่',
    leave: 'ออกจากหน้านี้',
  },
  unsure: {
    lost: 'ยังไม่แน่ใจว่าบันทึกแล้ว ถ้าออกตอนนี้ ให้ตรวจในรายการก่อนลงทะเบียนอีกครั้ง',
    leave: 'ออกจากหน้านี้',
  },
};

/** Whether the browser opens the link in another tab or window, and leaves this page as it is. */
const opensElsewhere = (event: MouseEvent) =>
  event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;

/** What the router keeps with each entry it makes in the tab's history: its place there, and its key. */
const entryOf = (state: unknown) => (state ?? {}) as { idx?: number; key?: string };

/** What stands in the way of the browser's Back and Forward while a guard is shown. */
let onHistoryMove: ((event: PopStateEvent) => void) | undefined;
/**
 * Chromium calls what listens to `popstate` in the order it was added, with no regard to
 * `capture`. So this listens from when the app is loaded, before BrowserRouter does: a guard
 * that began to listen once it is shown would hear of it only after the router had left.
 */
window.addEventListener('popstate', (event) => onHistoryMove?.(event));

/**
 * Asks before a link, the browser's Back, a reload or a closed tab leaves the page a form is
 * on (#108). Rendered only while leaving would lose something typed.
 */
export function UnsavedGuard({
  saveSoFar,
  primaryButton,
}: {
  saveSoFar: SaveSoFar;
  /** The look of staying, in the cover colour of the Module whose page it is on. */
  primaryButton: string;
}) {
  const id = useId();
  const session = useQuery(sessionQueryOptions);
  const { pathname, key } = useLocation();
  /** Where in the tab's history this page stands. */
  const place = useRef<number>(undefined);
  /** The way out that was stopped, to be taken if they still want to leave. */
  const [wayOut, setWayOut] = useState<() => void>();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (leaving) return;
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link || link.target === '_blank' || opensElsewhere(event)) return;
      // A field of this page, or another step of it.
      if (link.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      setWayOut(() => () => link.click());
    };
    // The browser asks in its own words before a reload or a closed tab.
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Chromium before 119 asks for this alone.
      event.returnValue = true;
    };
    // The browser may be ahead of the router, on the way back already: that is another entry.
    const { idx, key: keyNow = 'default' } = entryOf(window.history.state);
    if (keyNow === key) place.current = idx;
    // The browser has gone back already, and only the router has yet to follow: this returns
    // it to the page, for BrowserRouter has no blocker of its own.
    onHistoryMove = (event) => {
      const { idx: landed } = entryOf(event.state);
      const from = place.current;
      if (window.location.pathname === pathname || from === undefined || landed === undefined)
        return;
      event.stopImmediatePropagation();
      window.history.go(from - landed);
      setWayOut(() => () => window.history.go(landed - from));
    };
    // Before the router hears of it, wherever on the page the link is.
    document.addEventListener('click', onClick, { capture: true });
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, { capture: true });
      window.removeEventListener('beforeunload', onUnload);
      onHistoryMove = undefined;
    };
    // Each step of the page stands at another place in history.
  }, [leaving, pathname, key]);

  useEffect(() => {
    // Once nothing listens any more, so that it is not stopped again.
    if (leaving) wayOut?.();
  }, [leaving, wayOut]);

  if (!wayOut || leaving) return null;
  return (
    <PanelDialog
      labelledBy={`${id}-title`}
      describedBy={`${id}-lost`}
      held={false}
      onClose={() => setWayOut(undefined)}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id={`${id}-title`} className="text-title font-bold">
          ออกจากหน้านี้?
        </h2>
        {/* The page behind may be scrolled past the one in the strip. */}
        {showsSyntheticDataLabel(session.data) && <SyntheticDataLabel />}
      </div>
      <p id={`${id}-lost`} className="mt-1 text-pretty">
        {LEAVING[saveSoFar].lost}
      </p>
      <PanelActions>
        <button
          type="button"
          onClick={() => setWayOut(undefined)}
          className={`${primaryButton} h-[46px] flex-1 sm:h-[46px]`}
        >
          อยู่ต่อ
        </button>
        <button
          type="button"
          onClick={() => setLeaving(true)}
          className={`${irreversibleButtonClass} h-[46px] flex-1 sm:h-[46px]`}
        >
          {LEAVING[saveSoFar].leave}
        </button>
      </PanelActions>
    </PanelDialog>
  );
}
