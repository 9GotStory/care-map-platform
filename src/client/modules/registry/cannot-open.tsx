import { Link } from 'react-router';
import { linkClass } from '@/components/shell/form-controls';

/** A registry page opened without a Person it may show: why, and the way back to the list. */
export function CannotOpen({ title, reason }: { title: string; reason: string }) {
  return (
    <section className="max-w-xl space-y-2 rounded-xl border border-line bg-card p-6">
      <h1 className="text-title font-bold">{title}</h1>
      <p className="text-mute">{reason}</p>
      <Link to="/people" className={linkClass}>
        กลับไปที่คนในความดูแล
      </Link>
    </section>
  );
}
