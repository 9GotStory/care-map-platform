import type { ModuleHoldings } from '@shared/schemas/data-disposition';
import type { Condition } from '../condition';
import type { BackendModuleManifest } from '../modules/manifest';
import { holdsPersonData, stillHolds } from './coordinator';

/** What the registered Modules hold about a Person, for the Module that coordinates disposing of it. */
export class PersonData {
  constructor(private readonly modules: readonly BackendModuleManifest[]) {}

  /** Each Module that declares Person data, and whether it holds any about this Person. */
  async heldBy(db: D1Database, personId: string): Promise<ModuleHoldings[]> {
    const concerned = this.modules.filter(holdsPersonData);
    const answers = await Promise.all(
      concerned.map((manifest) => {
        const { sql, binds } = stillHolds(manifest, personId);
        return db
          .prepare(`SELECT (${sql}) AS holds`)
          .bind(...binds)
          .first<{ holds: number }>();
      }),
    );
    return concerned.map(({ moduleId, recordsAbout }, index) => ({
      moduleId,
      holds: recordsAbout === undefined ? 'unknown' : answers[index]?.holds === 0 ? 'no' : 'yes',
    }));
  }

  /** Whether any of them still holds something, or cannot tell. */
  heldByAny(personId: string): Condition {
    const asked = this.modules.map((manifest) => stillHolds(manifest, personId));
    return {
      sql: asked.map(({ sql }) => `(${sql})`).join(' OR ') || '0',
      binds: asked.flatMap(({ binds }) => binds),
    };
  }
}
