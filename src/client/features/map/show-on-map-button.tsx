import { focusRing } from '@/components/shell/form-controls';

/** In a row, the way to whoever it is of on the map beside the list; pressed again, it lets go. */
export function ShowOnMapButton({
  of,
  selected,
  onPress,
}: {
  of: string;
  selected: boolean;
  onPress: (button: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`ดูบนแผนที่ ${of}`}
      onClick={(event) => onPress(event.currentTarget)}
      // Above the row's own link to the person page.
      className={`relative z-10 h-11 rounded-lg border border-ctl bg-card px-2.5 text-sm font-semibold text-ink hover:bg-soft aria-pressed:border-module aria-pressed:bg-module aria-pressed:text-white sm:h-8 ${focusRing}`}
    >
      ดูบนแผนที่
    </button>
  );
}
