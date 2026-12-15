/**
 * DESIGN.md's Status Stamp in the one state there is until an Evacuation Status can be
 * recorded (#29): not yet contacted, a dotted empty box told by its form before any colour.
 * It records nothing yet, so it is neither a button nor drawn with the edit pencil.
 */
export function NotContactedStamp() {
  return (
    <span className="flex min-h-11 w-full items-center gap-2 rounded-[3px] border-[1.5px] border-dotted border-ink px-[9px] py-[5px] leading-[1.3] text-ink sm:w-[188px]">
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <rect x="1.8" y="1.8" width="12.4" height="12.4" rx="1.5" strokeDasharray="0.1 2.6" />
      </svg>
      <span className="min-w-0">
        <b className="block font-bold">ยังไม่ได้ติดต่อ</b>{' '}
        <small className="block text-label font-medium text-mute italic">ยังไม่มีบันทึก</small>
      </span>
    </span>
  );
}
