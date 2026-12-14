import { Link } from 'react-router';
import { useDocumentTitle } from '@/lib/use-document-title';
import { linkClass } from './form-controls';

/**
 * The page for an address the shell has no page for. A page the user may not open
 * is not drawn at all, so it lands here too, and the words never say which (ADR-0009).
 */
export function NotFoundPage() {
  useDocumentTitle('ไม่พบหน้านี้');
  return (
    <section className="max-w-xl space-y-3">
      <h1 className="text-xl leading-snug font-bold tracking-[-0.01em] sm:text-2xl">ไม่พบหน้านี้</h1>
      <Link to="/" className={`inline-flex min-h-11 items-center gap-1 sm:min-h-0 ${linkClass}`}>
        <span aria-hidden="true">←</span>
        กลับหน้าแรก
      </Link>
    </section>
  );
}
