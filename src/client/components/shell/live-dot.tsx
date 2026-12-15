/** DESIGN.md's live dot, with its halo: beside an event that is open now, and nothing else. */
export function LiveDot({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`size-[9px] shrink-0 rounded-full bg-flood shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-flood)_20%,transparent)] ${className}`}
    />
  );
}
