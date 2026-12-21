import type { Condition } from '../condition';
import type { BackendModuleManifest } from './manifest';

/**
 * Whether the Module holds any row at all, in any table its manifest declares. The platform is
 * no Module, and asks this itself so that none is taken as empty by forgetting to answer: only
 * whether a row exists, never what it says. The names come from the registered manifest, never
 * from a request.
 */
export const holdsData = ({ ownedTables }: BackendModuleManifest): Condition => ({
  sql: ownedTables.tables.map((table) => `EXISTS (SELECT 1 FROM "${table}")`).join(' OR ') || '0',
  binds: [],
});
