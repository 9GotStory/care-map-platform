import { useId, type ReactNode } from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { thaiDateOfInstant } from '@/lib/thai-date';

/** A registry section of the page, with when and by whom it was last recorded. */
export function Section({
  title,
  recorded,
  action,
  children,
}: {
  title: string;
  recorded?: { at: string; by: string | null } | null;
  /** What can be done to this section, beside its title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1.5 rounded-xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={id} className="text-title font-bold">
          {title}
        </h2>
        {action}
      </div>
      {children}
      {recorded && (
        <p className="text-label font-medium text-mute tabular-nums">
          บันทึกเมื่อ {thaiDateOfInstant(recorded.at)}
          {recorded.by ? ` โดย ${recorded.by}` : ''}
        </p>
      )}
    </section>
  );
}

/** Something not yet recorded, as its own line: never blank. */
export function Missing({ children }: { children: ReactNode }) {
  return (
    <p>
      <NotRecorded>{children}</NotRecorded>
    </p>
  );
}
