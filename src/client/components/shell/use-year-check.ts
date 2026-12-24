import { useEffect, useRef, useState } from 'react';
import { yearProblemOf } from '@/lib/date-draft';

/**
 * Checks a Buddhist Era year as soon as its box is left (#109), so that a Common Era year is
 * caught before the form is saved. It speaks of the year as it was left: any other typed
 * since takes the message away until the box is left again.
 *
 * Where a press is what left the box, the message waits until the press is over: its line
 * moves what is below it, and a button moved from under a press is never clicked.
 */
export function useYearCheck(year: string) {
  const [left, setLeft] = useState<string>();
  const pressing = useRef(false);
  useEffect(() => {
    const press = () => (pressing.current = true);
    const release = () => (pressing.current = false);
    // Captured, so that they come before the blur a press causes, and nothing keeps them away.
    document.addEventListener('mousedown', press, true);
    document.addEventListener('mouseup', release, true);
    return () => {
      document.removeEventListener('mousedown', press, true);
      document.removeEventListener('mouseup', release, true);
    };
  }, []);
  return {
    problem: left === year ? yearProblemOf(year) : undefined,
    onBlur: () => {
      const leave = () => setLeft(year);
      if (!pressing.current) leave();
      // The click comes right after the release, before anything a timer runs.
      else document.addEventListener('mouseup', () => setTimeout(leave), { once: true });
    },
  };
}
