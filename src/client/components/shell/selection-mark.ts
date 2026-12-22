/**
 * The One Selection Mark (DESIGN.md): whoever is selected looks the same in the list and on
 * the map, filled in the Module's cover colour with an outer ring. The colour is the one its
 * `ModuleCover` gives, on the element around the list and the map.
 */
export const selectedRingClass =
  'border-module shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--color-module)]';
export const selectedMarkClass = `${selectedRingClass} bg-module text-white`;
/** Their row in the list, a card on a phone. */
export const selectedRowClass =
  'bg-module-tint hover:bg-module-tint max-lg:border-module max-lg:bg-module-tint';
