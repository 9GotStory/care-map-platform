import { thaiDateOfInstant } from '@/lib/thai-date';

/** When something was recorded, and by whom unless the account is no longer known. */
export interface Recorded {
  at: string;
  by: string | null;
}

/** The day something was recorded and by whom, as every stamp on the person page says it. */
export const stampText = ({ at, by }: Recorded) =>
  `${thaiDateOfInstant(at)}${by ? ` โดย ${by}` : ''}`;
