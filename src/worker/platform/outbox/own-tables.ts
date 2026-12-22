import type { HandlerContext, Statement } from './handler';

/** A statement a handler may not have run; its code is what the delivery review shows (BEH-012). */
class StatementRefused extends Error {
  constructor(readonly code: 'FOREIGN_TABLE' | 'NOT_A_READ' | 'NOT_A_CHANGE') {
    super(code);
  }
}

/** One statement that starts so can write nothing, whatever follows. */
const ONE_READ = /^\s*select\b[^;]*$/i;

/** One statement that starts so changes rows at most, never the schema or a setting. */
const ONE_CHANGE = /^\s*(insert|update|delete|replace|with)\b[^;]*$/i;

/** What describes the database itself, and so every owner's tables. */
const DATABASE_SCHEMA = /^(sqlite|pragma)_/;

/** The name of every table and view in the database, whoever owns it. */
export async function tableNames(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'view')")
    .all<{ name: string }>();
  return results.map(({ name }) => name);
}

/**
 * The D1 adapter of the port a Module's handlers are given: it runs what they ask only over the
 * tables their manifest declares (ADR-0014).
 */
export class OwnTables {
  /** Every table that is not the Module's, by name: those of one word, and the others. */
  private readonly foreign: ReadonlySet<string>;
  private readonly foreignOddlyNamed: readonly string[];

  /** `existing` is every table there is, so that one nobody declares is refused too. */
  constructor(
    private readonly db: D1Database,
    declared: readonly string[],
    existing: readonly string[],
  ) {
    const own = new Set(declared.map((table) => table.toLowerCase()));
    const foreign = existing.map((table) => table.toLowerCase()).filter((table) => !own.has(table));
    this.foreign = new Set(foreign);
    this.foreignOddlyNamed = foreign.filter((table) => !/^\w+$/.test(table));
  }

  /** What a handler is handed. */
  readonly context: HandlerContext = {
    read: async <Row>(statement: Statement) => {
      // A write here would land outside the batch that keeps the effect and its record together.
      if (!ONE_READ.test(statement.sql)) throw new StatementRefused('NOT_A_READ');
      return (await this.prepare(statement).all<Row>()).results;
    },
  };

  /** The effect a handler returned, ready for the batch that delivers it. */
  changes(effect: readonly Statement[]): D1PreparedStatement[] {
    return effect.map((statement) => {
      if (!ONE_CHANGE.test(statement.sql)) throw new StatementRefused('NOT_A_CHANGE');
      return this.prepare(statement);
    });
  }

  /**
   * No SQL reaches a table without spelling its name, so a foreign name is refused wherever it
   * stands, in a comment or a text too: that needs no reading of the SQL, and misses none.
   */
  private prepare({ sql, binds }: Statement): D1PreparedStatement {
    const text = sql.toLowerCase();
    const words = text.match(/\w+/g) ?? [];
    if (
      words.some((word) => this.foreign.has(word) || DATABASE_SCHEMA.test(word)) ||
      this.foreignOddlyNamed.some((table) => text.includes(table))
    ) {
      throw new StatementRefused('FOREIGN_TABLE');
    }
    return this.db.prepare(sql).bind(...binds);
  }
}
