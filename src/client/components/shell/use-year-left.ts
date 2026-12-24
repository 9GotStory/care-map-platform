import { useState } from 'react';
import { yearProblemOf } from '@/lib/date-draft';

/**
 * Checks a Buddhist Era year as soon as its box is left (#109), so that a Common Era year is
 * caught before the form is saved. It speaks of the year as it was left: typing takes the
 * message away until the box is left again.
 */
export function useYearLeft(year: string) {
  const [left, setLeft] = useState<string>();
  return {
    problem: left === year ? yearProblemOf(year) : undefined,
    onBlur: () => setLeft(year),
  };
}
