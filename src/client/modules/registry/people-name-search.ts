import { useState } from 'react';
import { useLocation } from 'react-router';

/**
 * The name the people list is kept to, and the page of what it found. Neither is in the
 * address, so both are forgotten as soon as the list is left (Spec #1): a page of what was
 * found is no page of everyone.
 */
export function useNameSearch() {
  const { search } = useLocation();
  const [typed, type] = useState('');
  const [looked, setLooked] = useState<{ name: string; page: number; of: string }>();
  return {
    typed,
    type,
    /** What the list is kept to now. */
    name: looked?.name,
    /** The page of what was found: the first again once the address asks for another list. */
    page: looked?.of === search ? looked.page : 1,
    turnTo: (page: number) => setLooked(looked && { ...looked, page, of: search }),
    /** Keeps the list to this name; an empty one is let go. */
    keepTo: (wanted: string) => {
      const name = wanted.trim();
      setLooked(name === '' ? undefined : { name, page: 1, of: search });
    },
  };
}
