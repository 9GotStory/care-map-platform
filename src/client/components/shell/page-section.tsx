import { useId, type ReactNode } from 'react';
import { reachedTitleClass } from './page-style';

/** One titled section of a page that holds several, as the person page does. */
export function PageSection({
  title,
  headingId,
  action,
  children,
}: {
  title: string;
  /** Names its heading, where a link on the page leads to it: the heading can then take focus. */
  headingId?: string;
  /** What can be done to this section, beside its title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const ownId = useId();
  const id = headingId ?? ownId;
  return (
    <section aria-labelledby={id} className="space-y-1.5 rounded-xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2
          id={id}
          tabIndex={headingId === undefined ? undefined : -1}
          className={reachedTitleClass}
        >
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
