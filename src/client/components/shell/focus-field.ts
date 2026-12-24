/**
 * Moves focus to a field by its id: its control, or of its group the first that is wrong, else
 * the first that can be used.
 */
export function focusField(id: string) {
  const element = document.getElementById(id);
  const target =
    element instanceof HTMLFieldSetElement
      ? (element.querySelector('[aria-invalid="true"]') ??
        element.querySelector('input:enabled, select:enabled'))
      : element;
  if (target instanceof HTMLElement) target.focus();
}
