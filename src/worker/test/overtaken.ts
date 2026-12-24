import { env } from 'cloudflare:workers';

/** The bindings of a request that something else gets in before: between what it reads and saves. */
export function overtakenBy(something: () => unknown): Env {
  let overtaken = false;
  // Reads may be made in a batch too: the one that saves holds a statement that writes.
  let writes = false;
  const DB = new Proxy(env.DB, {
    get(db, property) {
      if (property === 'batch') {
        return async (statements: D1PreparedStatement[]) => {
          if (writes && !overtaken) {
            overtaken = true;
            await something();
          }
          return db.batch(statements);
        };
      }
      if (property === 'prepare') {
        return (sql: string) => {
          writes ||= /^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql);
          return db.prepare(sql);
        };
      }
      const value: unknown = Reflect.get(db, property, db);
      return typeof value === 'function' ? (value.bind(db) as unknown) : value;
    },
  });
  return { ...env, DB };
}
