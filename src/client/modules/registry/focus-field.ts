/** Moves focus to a field by its id: its control, or the first control of its group. */
export function focusField(id: string) {
  const element = document.getElementById(id);
  const target =
    element instanceof HTMLFieldSetElement ? element.querySelector('input, select') : element;
  if (target instanceof HTMLElement) target.focus();
}
