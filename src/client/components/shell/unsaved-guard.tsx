import { useEffect, useId, useState } from 'react';
import { useLocation } from 'react-router';
import { irreversibleButtonClass } from './form-controls';
import { PanelActions, PanelDialog } from './panel-dialog';

/** Whether the browser opens the link in another tab or window, and leaves this page as it is. */
const opensElsewhere = (event: MouseEvent) =>
  event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;

/** Where in the tab's history an entry stands, as the router numbers the ones it makes. */
const placeOf = (state: unknown) => (state as { idx?: number } | null)?.idx;

/**
 * Asks before a link, the browser's Back, a reload or a closed tab leaves the page a form is
 * on (#108). Rendered only while leaving would lose something typed.
 */
export function UnsavedGuard({
  outcomeUnknown,
  primaryButton,
}: {
  /** A save is under way or got no answer, so it may have happened. */
  outcomeUnknown: boolean;
  /** The look of staying, in the cover colour of the Module whose page it is on. */
  primaryButton: string;
}) {
  const id = useId();
  const location = useLocation();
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
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // The browser has gone back already, and only the router has yet to follow: this returns
    // it to the page, for BrowserRouter has no blocker of its own.
    const here = window.location.pathname;
    const place = placeOf(window.history.state);
    const onPopState = (event: PopStateEvent) => {
      const landed = placeOf(event.state);
      if (window.location.pathname === here || place === undefined || landed === undefined) return;
      event.stopImmediatePropagation();
      window.history.go(place - landed);
      setWayOut(() => () => window.history.go(landed - place));
    };
    // Before the router hears of it, wherever on the page the link is.
    document.addEventListener('click', onClick, { capture: true });
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('popstate', onPopState, { capture: true });
    return () => {
      document.removeEventListener('click', onClick, { capture: true });
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('popstate', onPopState, { capture: true });
    };
    // Each step of the page stands at another place in history.
  }, [leaving, location]);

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
      <h2 id={`${id}-title`} className="text-title font-bold">
        ออกจากหน้านี้?
      </h2>
      <p id={`${id}-lost`} className="mt-1 text-pretty">
        {outcomeUnknown
          ? 'ยังไม่แน่ใจว่าบันทึกแล้ว ถ้าออกตอนนี้ ข้อมูลที่กรอกไว้จะหายไป'
          : 'ข้อมูลที่กรอกไว้ยังไม่ได้บันทึกและจะหายไป'}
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
          {outcomeUnknown ? 'ออกจากหน้านี้' : 'ออกโดยไม่บันทึก'}
        </button>
      </PanelActions>
    </PanelDialog>
  );
}
