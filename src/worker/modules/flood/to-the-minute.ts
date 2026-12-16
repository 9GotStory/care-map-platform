const MINUTE = 60_000;

/**
 * An instant to the minute, as staff enter times: without seconds, so none decides which of
 * two statuses is later, nor puts one before the start of its event.
 */
export const toTheMinute = (instant: number) => Math.floor(instant / MINUTE) * MINUTE;
