import { useEffect, useRef } from 'react';

/**
 * A page turned starts from its top: on a phone its end is fifty cards further down. Gives
 * the list's table to focus and scroll to, and the way to turn to a page.
 */
export function usePageTurn(
  page: number,
  /** The page now on screen: the one before stands in while the next is read. */
  shown: number | undefined,
  setPage: (page: number) => void,
) {
  const table = useRef<HTMLTableElement>(null);
  const turning = useRef(false);
  useEffect(() => {
    if (!turning.current || shown !== page) return;
    turning.current = false;
    table.current?.focus({ preventScroll: true });
    table.current?.scrollIntoView({ block: 'start' });
  }, [shown, page]);
  const turnTo = (next: number) => {
    turning.current = true;
    setPage(next);
  };
  return { table, turnTo };
}
