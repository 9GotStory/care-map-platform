import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { createApp, type AppDependencies } from '../app';
import { MODULES } from '../modules';
import { mockAirQualityProvider } from '../modules/pm25/air-quality/mock-provider';
import { createPm25Module } from '../modules/pm25/manifest';
import { registryModule } from '../modules/registry/manifest';
import type { MockScript } from '../platform/configuration';
import { createScheduledHandler } from '../scheduled';
import { recordedStatuses } from './modules';

/**
 * Care Map with the mock air-quality provider, for the tests that watch the air (#41, #42).
 * Synthetic Data only (ADR-0018).
 */

const WATCH = 'https://caremap.test/api/modules/pm25/watch';

/** Who asks unless a test says otherwise; the test file seeds the account. */
const DHO_STAFF = { 'X-Test-Identity': 'test|pm25-district' };

const activated: AppDependencies['moduleStatuses'] = recordedStatuses(MODULES, [
  ['registry', 'activated'],
  ['pm25', 'activated'],
]);

interface Scene {
  /** What the mock provider plays; current readings unless a test says otherwise. */
  script?: MockScript;
  /** The deployment's configuration, when it is not the one every test file shares. */
  deployment?: Cloudflare.Env;
  dependencies?: AppDependencies;
}

/**
 * A synthetic district of its own, with this many subdistricts, so that a test
 * starts with nothing stored and no count of subdistricts is built in (BEH-058).
 */
export function district(code: string, subdistricts: number) {
  const codes = Array.from({ length: subdistricts }, (_, index) => `${code}0${index + 1}`);
  const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore
  return {
    codes,
    deployment: {
      ...env,
      GEOGRAPHIC_SCOPE_DISTRICT: code,
      SUBDISTRICT_BOUNDARIES: JSON.stringify(Object.fromEntries(codes.map((c) => [c, square]))),
    } as Cloudflare.Env,
  };
}

/** Care Map at one moment, with the mock provider playing a script. */
export function airQualityAt(
  moment: string,
  { script, deployment = env, dependencies: extra }: Scene = {},
) {
  const now = () => Date.parse(moment);
  const dependencies: AppDependencies = {
    modules: [registryModule, createPm25Module(() => mockAirQualityProvider({ now, script }))],
    moduleStatuses: activated,
    now,
    ...extra,
  };
  return {
    tick: () =>
      createScheduledHandler(dependencies)(
        createScheduledController(),
        deployment,
        createExecutionContext(),
      ),
    watch: (headers: Record<string, string> = DHO_STAFF) =>
      createApp(dependencies).request(WATCH, { headers }, deployment),
    /** One subdistrict's reading history; `query` is the query string, with its question mark. */
    history: (code: string, query = '', headers: Record<string, string> = DHO_STAFF) =>
      createApp(dependencies).request(`${WATCH}/${code}/history${query}`, { headers }, deployment),
  };
}

export const forgetReadings = (db: D1Database) =>
  db.batch(
    ['pm25_air_quality_reading', 'pm25_retrieval_outcome', 'pm25_retrieval'].map((table) =>
      db.prepare(`DELETE FROM ${table}`),
    ),
  );
