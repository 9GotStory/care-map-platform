import type { AveragingPeriod } from '@shared/schemas/air-quality';
import type { MockScript } from '../../../platform/configuration';
import type { AirQualityProvider } from './provider';

const HOUR_MS = 3_600_000;

const SOURCE = {
  sourceId: 'mock',
  // Named as a mock, so that its figures are never attributed to a real agency (story 13).
  sourceName: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)',
};

/** How far from the present hour a script dates its readings. */
const HOURS_AHEAD: Partial<Record<MockScript, number>> = { future: 1, repeated: -1, old: -5 };

/** The made-up 1-hour and 24-hour figures for the subdistrict at this place in the list. */
function figuresOf(
  script: MockScript,
  index: number,
  hourOfDay: number,
): [oneHour: number, twentyFourHours: number] {
  if (script === 'invalid') return [Number.NaN, -1];
  if (script === 'zero') return [0, 0];
  // A series climbs, or falls, by the hour through each day.
  const steps = script === 'rising' ? hourOfDay : script === 'falling' ? 23 - hourOfDay : 0;
  return [24.7 + index + 3 * steps, 23.9 + index + steps];
}

/**
 * The mock air-quality provider: the only adapter until a real source is approved
 * (ADR-0025, OI-20, OI-34). It makes up its figures and makes no network request.
 */
export function mockAirQualityProvider({
  now,
  script = 'current',
}: {
  now: () => number;
  script?: MockScript;
}): AirQualityProvider {
  return {
    ...SOURCE,
    updateIntervalMinutes: 60,
    averagingPeriods: ['1h', '24h'],
    async latest(subdistrictCodes) {
      if (script === 'failure') throw new Error('The mock provider was told to fail');
      const thisHour = Math.floor(now() / HOUR_MS) * HOUR_MS;
      const dataTime = new Date(thisHour + (HOURS_AHEAD[script] ?? 0) * HOUR_MS).toISOString();
      const reading = (averagingPeriod: AveragingPeriod, value: number) => ({
        ...SOURCE,
        averagingPeriod,
        value,
        dataTime,
        nature: 'satellite_derived' as const,
      });
      const answered = script === 'partial' ? subdistrictCodes.slice(0, -1) : subdistrictCodes;
      return answered.map((subdistrictCode, index) => {
        if (script === 'absent') return { subdistrictCode, noUsableValue: 'absent_or_invalid' };
        const [oneHour, twentyFourHours] = figuresOf(
          script,
          index,
          new Date(thisHour).getUTCHours(),
        );
        return {
          subdistrictCode,
          readings: [reading('1h', oneHour), reading('24h', twentyFourHours)],
        };
      });
    },
  };
}
