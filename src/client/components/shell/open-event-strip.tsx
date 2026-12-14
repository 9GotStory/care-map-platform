import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type {
  OpenEventEntry,
  OpenEventKnowledge,
  OpenEvents,
} from '@/features/open-events/queries';
import { DataQualityTag } from './data-quality-tag';
import { focusRing, linkClass } from './form-controls';
import { LOADING } from './loading-placeholder';
import { SyntheticDataLabel } from './synthetic-data-label';

const declaredFormat = new Intl.DateTimeFormat('th-TH', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Bangkok',
});

/** How long an event has been open, in the largest unit that says it plainly. */
function openFor(declaredAt: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(declaredAt)) / 60_000));
  if (minutes < 60) return `${minutes} นาที`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} ชม.`;
  return `${Math.floor(minutes / (24 * 60))} วัน`;
}

/** An entry is a link to its work page, or the same words with no link for a user who may not open it. */
function EntryLink({ link, children }: { link: string | null; children: ReactNode }) {
  return link === null ? (
    <span className="inline-flex items-center">{children}</span>
  ) : (
    // 44px to tap on a phone, whatever the height of what it holds.
    <Link
      to={link}
      className={`group inline-flex min-h-11 items-center rounded-[4px] sm:min-h-0 ${focusRing}`}
    >
      {children}
    </Link>
  );
}

/** One open event as the strip and the district overview show it. */
export function OpenEventLine({ entry, now }: { entry: OpenEventEntry; now: number }) {
  // River Blue says "this opens"; an entry the user may not open keeps its words in ink.
  const name = entry.link === null ? 'text-ink' : 'text-flood group-hover:underline';
  if (entry.state === 'proposed') {
    return (
      <EntryLink link={entry.link}>
        {/* DESIGN.md's proposed chip: dashed, because a dashed outline means pending and nothing else. */}
        <span className="inline-flex min-h-7 items-center rounded-full border-[1.5px] border-dashed border-haze bg-card px-[11px] text-label font-semibold text-haze group-hover:underline">
          {entry.name} {entry.area} · รอยืนยัน
        </span>
      </EntryLink>
    );
  }
  return (
    <EntryLink link={entry.link}>
      <span className="inline-flex flex-wrap items-center gap-x-2 text-mute">
        {/* DESIGN.md's live dot, with its halo. */}
        <span
          aria-hidden="true"
          className="size-[9px] shrink-0 rounded-full bg-flood shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-flood)_20%,transparent)]"
        />
        <b className={`font-bold ${name}`}>
          {entry.name} {entry.area}
        </b>
        <span className="tabular-nums">
          ประกาศ {declaredFormat.format(new Date(entry.declaredAt))} · เปิดอยู่{' '}
          {openFor(entry.declaredAt, now)}
        </span>
      </span>
    </EntryLink>
  );
}

/**
 * DESIGN.md's open-event strip: under the shell on every page while an event is
 * open, and absent otherwise (information architecture §3).
 */
export function OpenEventStrip({
  openEvents,
  syntheticDataLabel,
}: {
  openEvents: OpenEvents;
  /** Whether the Synthetic Data label is shown; in the strip it sits at the far right. */
  syntheticDataLabel: boolean;
}) {
  return (
    <div
      role="region"
      aria-label="เหตุการณ์ที่เปิดอยู่"
      className="border-b border-flood-line bg-flood-tint"
    >
      <div className="mx-auto flex min-h-[46px] max-w-5xl flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-2 text-label sm:py-1.5 sm:text-(length:--text-secondary)">
        {openEvents.entries.map((entry) => (
          <OpenEventLine
            key={`${entry.moduleId}:${entry.key}`}
            entry={entry}
            now={openEvents.readAt}
          />
        ))}
        <OpenEventKnowledgeNote openEvents={openEvents} />
        {syntheticDataLabel && (
          <span className="ml-auto">
            <SyntheticDataLabel />
          </span>
        )}
      </div>
    </div>
  );
}

const UNKNOWN = 'ไม่ทราบว่ามีเหตุการณ์เปิดอยู่หรือไม่';
const INCOMPLETE = 'รายการอาจไม่ครบ';

/** What is missing from the list, if anything, with a retry beside it. */
export function OpenEventKnowledgeNote({ openEvents }: { openEvents: OpenEvents }) {
  const { knowledge, retry, retrying } = openEvents;
  if (knowledge === 'all') return null;
  return (
    // The tag and its retry wrap as one, so the action stays beside what it answers.
    <span className="inline-flex flex-wrap items-center gap-x-3">
      {/* Not knowing is a data-quality state: violet and outlined, never red (Third Language Rule). */}
      <DataQualityTag>{knowledge === 'nothing' ? UNKNOWN : INCOMPLETE}</DataQualityTag>
      {/*
        A text action, still 44px to tap on a phone. While it reads again it cannot be sent
        twice (#120), yet keeps the focus of the user who pressed it, so it is not `disabled`.
        Its busy word stays Pencil Grey, not DESIGN.md's Faint: Faint on the strip's tint is
        about 3.4:1, too faint for a word that says what is happening.
      */}
      <button
        type="button"
        onClick={retrying ? undefined : retry}
        aria-disabled={retrying}
        aria-busy={retrying}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center sm:min-h-0 sm:min-w-0 ${linkClass} aria-disabled:cursor-not-allowed aria-disabled:text-mute aria-disabled:no-underline`}
      >
        {/* Both words share one cell, so the action keeps the width of the wider and the strip never reflows. */}
        <span className="grid">
          <span aria-hidden={retrying} className={`[grid-area:1/1] ${retrying ? 'invisible' : ''}`}>
            ลองใหม่
          </span>
          <span
            aria-hidden={!retrying}
            className={`[grid-area:1/1] ${retrying ? '' : 'invisible'}`}
          >
            {LOADING}
          </span>
        </span>
      </button>
    </span>
  );
}

/**
 * Reads out a change to the strip. It is on the page from sign-in, empty while
 * nothing is open, because a live region that arrives already filled is often
 * not read out; and it holds no times, so the minutes ticking by stay quiet.
 */
export function OpenEventAnnouncer({
  entries,
  knowledge,
}: {
  entries: readonly OpenEventEntry[];
  knowledge: OpenEventKnowledge;
}) {
  const names = entries.map(
    (entry) => `${entry.name} ${entry.area}${entry.state === 'proposed' ? ' · รอยืนยัน' : ''}`,
  );
  const news = [
    names.length > 0 ? `เหตุการณ์ที่เปิดอยู่: ${names.join(', ')}` : undefined,
    { all: undefined, part: INCOMPLETE, nothing: UNKNOWN }[knowledge],
  ].filter((line) => line !== undefined);
  return (
    <p role="status" aria-label="แจ้งเหตุการณ์" className="sr-only">
      {news.join(' · ')}
    </p>
  );
}
