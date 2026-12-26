import { env } from 'cloudflare:workers';
import { createApp } from '../app';
import { sourceUpdateRoutes } from '../synthetic-thaiphc';
import { testIdentity } from '../test-identity';
import type { ThaiPhc } from '../thaiphc';

export interface MadeUpDistrict {
  subdistricts: { code: string; name: string }[];
  villages: {
    code: string;
    number: number;
    name: string;
    subdistrict: string;
    unit?: string | null;
  }[];
  units: {
    code: string;
    five?: string | null;
    nine?: string | null;
    name: string;
    type?: string;
  }[];
}

/** A ThaiPHC that answers with this district, in ThaiPHC's own words, whatever district it is asked for. */
export function thaiPhcOf({ subdistricts, villages, units }: MadeUpDistrict): ThaiPhc {
  return {
    subdistricts: async () => ({
      items: subdistricts.map(({ code, name }) => ({ code, name_th: name, postal_code: '00000' })),
    }),
    villages: async () => ({
      items: villages.map(({ code, number, name, subdistrict, unit = null }) => ({
        code,
        village_no: number,
        name_th: name,
        subdistrict_code: subdistrict,
        health_service_code: unit,
      })),
    }),
    healthServices: async () => ({
      items: units.map(({ code, five = null, nine = null, name, type = 'รพ.สต.' }) => ({
        health_service_code: code,
        legacy_5digit_code: five,
        legacy_9digit_code: nine,
        health_service_name_th: name,
        health_service_type: { id: 'made-up', name_th: type },
      })),
    }),
  };
}

/** Starts a Source Update from this ThaiPHC, as a developer does from the synthetic one. */
export async function updateFrom(thaiPhc: ThaiPhc): Promise<Response> {
  return createApp(testIdentity, sourceUpdateRoutes(thaiPhc)).request(
    '/api/synthetic-source/update',
    { method: 'POST' },
    env,
  );
}

/** What Care Map holds of ThaiPHC, whole rows: no route shows the villages yet. */
export async function thaiPhcCopy() {
  const [subdistricts, villages, units] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM subdistrict ORDER BY code'),
    env.DB.prepare('SELECT * FROM village ORDER BY code'),
    env.DB.prepare('SELECT * FROM service_unit ORDER BY code'),
  ]);
  return {
    subdistricts: subdistricts?.results,
    villages: villages?.results,
    units: units?.results,
  };
}
