/** What every save button reads while its save is under way (#26). */
const SAVING = 'กำลังบันทึก…';

/**
 * A form's save button. While its save is under way it reads "กำลังบันทึก…" and refuses
 * another press, but stays focusable (aria-disabled, not disabled), so the keyboard is not
 * dropped to the page (#26). Both words share one cell, so the button keeps the width of
 * the wider and nothing around it moves.
 */
export function SaveButton({
  label,
  saving,
  busyLabel = SAVING,
  blocked = saving,
  value,
  describedBy,
  onPress,
  className,
}: {
  label: string;
  /** This button's save is under way. */
  saving: boolean;
  /** What it reads meanwhile, where the press saves nothing. */
  busyLabel?: string;
  /** Another save of the same form is under way (the other choice of a pair). */
  blocked?: boolean;
  /** Which choice this is, when a form has more than one save button. */
  value?: string;
  /** The id of what pressing it does, where its label alone does not say. */
  describedBy?: string;
  /** What it does when it must never be what Enter in a field presses: it is then no submit button. */
  onPress?: () => void;
  /** The button's look from form-controls. */
  className: string;
}) {
  return (
    <button
      aria-describedby={describedBy}
      type={onPress ? 'button' : 'submit'}
      value={value}
      aria-disabled={blocked}
      // Pressing it, or Enter in a field, while a save is under way sends nothing.
      onClick={(event) => {
        // Nor does the second press of a double-click: the button may have become the next step's.
        if (blocked || event.detail > 1) event.preventDefault();
        else onPress?.();
      }}
      className={`${className} inline-grid place-items-center aria-disabled:cursor-not-allowed aria-disabled:border-rule aria-disabled:bg-card aria-disabled:text-faint aria-disabled:hover:bg-card aria-disabled:hover:no-underline`}
    >
      <span aria-hidden={saving} className={`[grid-area:1/1] ${saving ? 'invisible' : ''}`}>
        {label}
      </span>
      <span aria-hidden={!saving} className={`[grid-area:1/1] ${saving ? '' : 'invisible'}`}>
        {busyLabel}
      </span>
    </button>
  );
}
