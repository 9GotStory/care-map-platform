import { env } from 'cloudflare:workers';

/** The bindings of a request that something else gets in before: between what it reads and saves. */
export function overtakenBy(something: () => unknown): Env {
  let overtaken = false;
  const DB = new Proxy(env.DB, {
    get(db, property) {
      if (property === 'batch') {
        return async (statements: D1PreparedStatement[]) => {
          if (!overtaken) {
            overtaken = true;
            await something();
          }
          return db.batch(statements);
        };
      }
      const value: unknown = Reflect.get(db, property, db);
      return typeof value === 'function' ? (value.bind(db) as unknown) : value;
    },
  });
  return { ...env, DB };
}
