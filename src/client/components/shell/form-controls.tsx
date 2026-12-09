import type { ReactNode } from 'react';

/** Field, select and textarea chrome from DESIGN.md: 42px, Control Hairline, 8px radius. */
export const controlClass =
  'h-[42px] rounded-lg border border-ctl bg-card px-2.5 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

export const textareaClass =
  'min-h-[84px] rounded-lg border border-ctl bg-card px-2.5 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

export const primaryButtonClass =
  'h-[42px] rounded-lg bg-flood px-[14px] font-semibold text-white hover:bg-flood-deep disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

export const secondaryButtonClass =
  'h-[42px] rounded-lg border border-ctl bg-card px-[14px] font-semibold text-ink hover:bg-soft disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

export const linkClass =
  'rounded-[4px] font-semibold text-flood hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

/** DESIGN.md's save-failure form: Critical Wash, a 1.5px red outline and Critical Ink. */
export function FailureAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="max-w-xl rounded-lg border-[1.5px] border-crit bg-crit-tint p-4 text-crit-ink"
    >
      {children}
    </p>
  );
}
