/** A control's wiring: its id, and when invalid, the message that describes it. */
export interface ControlProps {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

const errorIdOf = (id: string) => `${id}-error`;

/** Props for a control that may be invalid, and the error line shown under it. */
export function wiring(id: string, error: string | undefined) {
  return {
    control: {
      id,
      ...(error ? { 'aria-invalid': true as const, 'aria-describedby': errorIdOf(id) } : {}),
    },
    message: error ? (
      <p id={errorIdOf(id)} className="text-sm font-semibold text-crit-ink">
        {error}
      </p>
    ) : null,
  };
}
