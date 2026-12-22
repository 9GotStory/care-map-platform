import type { ModuleHoldings } from '@shared/schemas/data-disposition';
import type { Condition } from '../condition';
import type { BackendModuleManifest } from '../modules/manifest';
import { coordinates, holdsPersonData, stillHolds } from './coordinator';

/**
 * What the registered Modules hold about a Person, for the Module that coordinates disposing of
 * it. That Module is not among them: it disposes of its own once the others have (#105).
 */
export class PersonHoldings {
  private readonly modules: readonly BackendModuleManifest[];

  constructor(modules: readonly BackendModuleManifest[]) {
    this.modules = modules.filter(
      (manifest) => holdsPersonData(manifest) && !coordinates(manifest, 'data-disposition'),
    );
  }

  /** Each Module the disposition concerns, and whether it holds any data about this Person. */
  async heldBy(db: D1Database, personId: string): Promise<ModuleHoldings[]> {
    const answers = await Promise.all(
      this.modules.map((manifest) => {
        const { sql, binds } = stillHolds(manifest, personId);
        return db
          .prepare(`SELECT (${sql}) AS holds`)
          .bind(...binds)
          .first<{ holds: number }>();
      }),
    );
    return this.modules.map(({ moduleId, recordsAbout }, index) => ({
      moduleId,
      holds: answers[index]?.holds === 0 ? 'no' : recordsAbout === undefined ? 'unknown' : 'yes',
    }));
  }

  /** Whether what they hold about the Person is still as it was answered. */
  unchangedSince(personId: string, answered: readonly ModuleHoldings[]): Condition {
    const holds = new Map(answered.map((one) => [one.moduleId, one.holds !== 'no']));
    const asked = this.modules.map((manifest) => ({
      ...stillHolds(manifest, personId),
      before: holds.get(manifest.moduleId) ? 1 : 0,
    }));
    return {
      sql: asked.map(({ sql, before }) => `(${sql}) = ${before}`).join(' AND ') || '1',
      binds: asked.flatMap(({ binds }) => binds),
    };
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
