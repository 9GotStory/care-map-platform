import { useEffect, useRef, type ReactNode } from 'react';

/** A saved change, said once in the success colours with a tick (DESIGN.md: OK). */
export function SavedNotice({ children }: { children: ReactNode }) {
  const notice = useRef<HTMLParagraphElement>(null);
  // The page opens wherever the form was scrolled to: the keyboard and the view go to what was saved.
  useEffect(() => notice.current?.focus(), []);
  return (
    <p
      ref={notice}
      tabIndex={-1}
      role="status"
      className="flex scroll-mt-4 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border-[1.5px] border-ok bg-ok-tint px-3 py-2 text-ok-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
      {children}
    </p>
  );
}
