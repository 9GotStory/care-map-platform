import { useId, type ReactNode } from 'react';
import type { PartState } from '@shared/schemas/person';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { thaiDateOfInstant } from '@/lib/thai-date';
import { SECTION_PART_LABEL } from './people-labels';
import type { PersonView } from './people-queries';

type SectionState = PersonView['sections'][keyof PersonView['sections']];
export type Recorded = { at: string; by: string | null };

/** A registry section of the page: what of it is recorded and since when, then its facts (#1 story 93). */
export function Section({
  title,
  state,
  action,
  children,
}: {
  title: string;
  state: SectionState;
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
      <StateLines state={state} />
      {children}
    </section>
  );
}

/**
 * What the section holds. The stamp shares its line with "recorded", and what is not
 * recorded or not known follows on lines of its own, so the stamp never seems to date
 * a gap (9GotStory/care-map#180).
 */
function StateLines({ state }: { state: SectionState }) {
  const labels = (wanted: PartState) =>
    state.parts
      .filter((part) => part.state === wanted)
      .map(({ part }) => SECTION_PART_LABEL[part])
      .join(', ');
  const recorded = state.parts.filter((part) => part.state === 'recorded').length;
  const said = [
    recorded === state.parts.length ? 'บันทึกแล้ว' : recorded > 0 ? 'บันทึกแล้วบางส่วน' : undefined,
    state.confirmed && `ล่าสุด ${stampText(state.confirmed)}`,
  ].filter(Boolean);
  const unknown = labels('unknown');
  const notRecorded = labels('not_recorded');
  return (
    <div className="space-y-0.5 pb-1 text-label font-medium tabular-nums">
      {said.length > 0 && <p className="text-mute">{said.join(' · ')}</p>}
      {unknown && (
        <p>
          <NotRecorded>ไม่ทราบ: {unknown}</NotRecorded>
        </p>
      )}
      {notRecorded && (
        <p>
          <NotRecorded>ยังไม่บันทึก: {notRecorded}</NotRecorded>
        </p>
      )}
    </div>
  );
}

/** The day something was recorded and by whom. */
export const stampText = (recorded: Recorded) =>
  `${thaiDateOfInstant(recorded.at)}${recorded.by ? ` โดย ${recorded.by}` : ''}`;

/** When one fact was recorded and by whom, right under the fact it dates (DESIGN.md: the Dated Stamp). */
export function FactStamp({ recorded }: { recorded: Recorded | null }) {
  if (recorded === null) return null;
  return <p className="text-sm text-mute tabular-nums">บันทึก {stampText(recorded)}</p>;
}

/** Something not yet recorded, as its own line: never blank. */
export function Missing({ children }: { children: ReactNode }) {
  return (
    <p>
      <NotRecorded>{children}</NotRecorded>
    </p>
  );
}
