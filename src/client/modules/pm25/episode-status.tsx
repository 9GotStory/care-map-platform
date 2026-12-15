import type { EpisodeStatus } from './episode-queries';

const STATUS: Record<EpisodeStatus, { label: string; form: string }> = {
  proposed: { label: 'รอยืนยัน', form: 'border-dashed border-haze bg-card text-haze' },
  confirmed: { label: 'ยืนยันแล้ว', form: 'border-haze bg-card text-haze' },
  dismissed: { label: 'ไม่ยืนยัน', form: 'border-ctl bg-card text-mute line-through' },
  closed: { label: 'ปิดแล้ว', form: 'border-transparent bg-soft text-mute' },
};

/**
 * DESIGN.md's Episode Capsule: where a PM2.5 Episode stands, told by its form before its
 * colour. Never a reading's figure, a Status Stamp or a data-quality tag.
 */
export function EpisodeCapsule({ status }: { status: EpisodeStatus }) {
  const { label, form } = STATUS[status];
  return (
    <span
      className={`inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-[11px] text-label font-semibold whitespace-nowrap ${form}`}
    >
      {status === 'confirmed' && (
        <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      )}
      {label}
    </span>
  );
}
