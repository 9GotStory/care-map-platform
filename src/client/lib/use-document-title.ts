import { useEffect } from 'react';

/**
 * Names the page in the browser tab and history (WCAG 2.4.2). A title never holds
 * personal data, since the browser keeps it in history beyond the session.
 */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · Care Map`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
