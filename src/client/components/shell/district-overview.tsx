import { Fragment, useId } from 'react';
import { Link } from 'react-router';
import type { OpenEvents } from '@/features/open-events/queries';
import { useDocumentTitle } from '@/lib/use-document-title';
import type { HomeTile, OverviewSection } from '@/modules/manifest';
import { DataQualityTag } from './data-quality-tag';
import { FigurePlaceholder } from './loading-placeholder';
import { OpenEventKnowledgeNote, OpenEventLine } from './open-event-strip';
import { pageTitleClass } from './page-style';

const figureFormat = new Intl.NumberFormat('th-TH');

/** DESIGN.md's Count Group cell: a label over a Figure, the whole cell opening the list behind it. */
function FigureTile({ tile }: { tile: HomeTile }) {
  const figure = tile.useFigure();
  return (
    <Link
      to={tile.to}
      // The focus outline is drawn inside the cell: the group clips whatever falls outside it.
      className="group block border-r border-b border-line px-[18px] pt-[9px] pb-[10px] hover:bg-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-flood"
    >
      <span className="block text-(length:--text-secondary) font-semibold text-mute group-hover:underline">
        {tile.label}
      </span>
      {/* Every state sits in one line box of a Figure's height, so the cells line up. */}
      <span
        className={`mt-0.5 flex min-h-8 gap-1.5 ${figure.status === 'known' ? 'items-baseline' : 'items-center'}`}
      >
        {figure.status === 'known' && (
          <>
            <span className="text-figure-phone font-bold tabular-nums sm:text-figure">
              {figureFormat.format(figure.value)}
            </span>
            {tile.unit && (
              <span className="text-(length:--text-secondary) font-medium text-mute">
                {/* Read as "12 คน", not "12คน"; the gap draws the space. */} {tile.unit}
              </span>
            )}
          </>
        )}
        {/* An unknown figure is never drawn as nought (Unknown Is Counted Rule). */}
        {figure.status === 'unknown' && <DataQualityTag>ไม่ทราบ</DataQualityTag>}
        {figure.status === 'loading' && <FigurePlaceholder />}
      </span>
    </Link>
  );
}

/**
 * The home of District Health Office Staff (information architecture §2): the open
 * events first, then the figures Modules contribute, each opening the list behind it, then
 * the sections they draw themselves.
 */
export function DistrictOverview({
  openEvents,
  tiles,
  sections,
}: {
  openEvents: OpenEvents;
  /** The figures Activated Modules contribute, in the order they are registered. */
  tiles: readonly HomeTile[];
  /** What Activated Modules draw beneath the figures, in the same order. */
  sections: readonly OverviewSection[];
}) {
  useDocumentTitle('ภาพรวมอำเภอ');
  const title = useId();
  const { entries, knowledge, settled, readAt } = openEvents;
  return (
    <section aria-labelledby={title} className="space-y-6">
      <h1 id={title} className={pageTitleClass}>
        ภาพรวมอำเภอ
      </h1>
      <div className="space-y-2">
        <h2 className="text-title font-bold">เหตุการณ์ที่เปิดอยู่</h2>
        {settled && entries.length === 0 && knowledge === 'all' && (
          <p className="text-mute">ไม่มีเหตุการณ์ที่เปิดอยู่</p>
        )}
        {entries.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line bg-card">
            {entries.map((entry) => (
              <li key={`${entry.moduleId}:${entry.key}`} className="px-4 py-2.5">
                <OpenEventLine entry={entry} now={readAt} />
              </li>
            ))}
          </ul>
        )}
        <OpenEventKnowledgeNote openEvents={openEvents} />
      </div>
      <div className="space-y-2">
        <h2 className="text-title font-bold">งานที่รอ</h2>
        {tiles.length === 0 ? (
          <p className="text-mute">ยังไม่มีตัวเลขจากงานใด</p>
        ) : (
          // Hairline dividers between white cells, two columns on a phone; one row stretches
          // to the full width. Each cell draws its right and bottom rule, and the outer ones
          // fall outside the clipped edge.
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            <div className="-mr-px -mb-px grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
              {tiles.map((tile) => (
                <FigureTile key={tile.key} tile={tile} />
              ))}
            </div>
          </div>
        )}
      </div>
      {sections.map(({ key, section }) => (
        <Fragment key={key}>{section}</Fragment>
      ))}
    </section>
  );
}
