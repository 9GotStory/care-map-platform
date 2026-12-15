import { useSearchParams } from 'react-router';

/**
 * The page of a list, kept in the address as `?page=` beside whatever else is there, so
 * back, reload and coming back from a person return to it. Anything but a page is the first.
 */
export function usePageInAddress(options?: { replace: boolean }) {
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Number.parseInt(search.get('page') ?? '1', 10) || 1);
  const turnTo = (next: number) =>
    setSearch((current) => {
      const params = new URLSearchParams(current);
      if (next === 1) params.delete('page');
      else params.set('page', String(next));
      return params;
    }, options);
  return [page, turnTo] as const;
}
