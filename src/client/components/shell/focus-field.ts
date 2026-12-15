/** Moves focus to a field by its id: its control, or the first of its group that can be used. */
export function focusField(id: string) {
  const element = document.getElementById(id);
  const target =
    element instanceof HTMLFieldSetElement
      ? element.querySelector('input:enabled, select:enabled')
      : element;
  if (target instanceof HTMLElement) target.focus();
}
