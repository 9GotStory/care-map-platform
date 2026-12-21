import { useEffect, useRef, useState, type FormEvent } from 'react';

/**
 * A save stopped before sending: the keyboard goes to the first thing to correct. `stopped` is
 * called with the form, once its problems are set.
 */
export function useFirstProblem() {
  const form = useRef<HTMLFormElement | null>(null);
  const [attempts, setAttempts] = useState(0);
  useEffect(() => {
    if (attempts === 0) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input')
      ?.focus();
  }, [attempts]);
  return (event: FormEvent<HTMLFormElement>) => {
    form.current = event.currentTarget;
    setAttempts((count) => count + 1);
  };
}
