import { Link } from 'react-router';
import { PERSON_DECEASED } from './people-labels';
import { usePeopleListWords } from './people-list-words';
import { linkClass } from '@/components/shell/form-controls';
import { pageTitleClass } from '@/components/shell/page-style';

/** A registry page opened without a Person it may show: why, and the way back to the list. */
export function CannotOpen({ title, reason }: { title: string; reason: string }) {
  const { title: listTitle } = usePeopleListWords();
  return (
    <section className="max-w-xl space-y-2 rounded-xl border border-line bg-card p-6">
      <h1 className={pageTitleClass}>{title}</h1>
      <p className="text-mute">{reason}</p>
      <Link to="/people" className={linkClass}>
        กลับไปที่{listTitle}
      </Link>
    </section>
  );
}

/** In place of a form that only a death stops (#21), as for a Caregiver: nothing more is recorded. */
export function RecordIsClosed() {
  return <p>{PERSON_DECEASED}</p>;
}
