import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { handlerPortNamesNoD1Type } from './dep-009.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [handlerPortNamesNoD1Type],
    exceptions: [],
    today: '2026-12-22',
  });
}

const PORT = 'src/worker/platform/outbox/handler.ts';
const PORT_AS_IT_IS =
  'export interface Statement { sql: string; binds: readonly unknown[] }\n' +
  'export interface HandlerContext { read<Row>(statement: Statement): Promise<Row[]> }\n';

describe("DEP-009: the port a Module's handlers are written against names no D1 type", () => {
  it('allows the port, and a Module file that writes a handler against it', () => {
    const report = check({
      [PORT]: PORT_AS_IT_IS,
      'src/worker/modules/flood/lifecycle/handlers.ts':
        "import type { EventHandler } from '../../../platform/outbox/handler';\n" +
        "export const onDeath: EventHandler = async () => [{ sql: 'DELETE FROM flood_x', binds: [] }];\n",
    });
    expect(report.ok).toBe(true);
  });

  it.each([
    ['the database', 'export interface HandlerContext { db: D1Database }\n', 'D1Database'],
    [
      'a prepared statement',
      'export type EventHandler = () => Promise<readonly D1PreparedStatement[]>;\n',
      'D1PreparedStatement',
    ],
  ])('catches %s named in the port', (_label, source, name) => {
    const report = check({ [PORT]: source });
    expect(report.violations).toEqual([
      { ruleId: 'DEP-009', path: PORT, message: `names the D1 type ${name}` },
    ]);
  });

  it('catches a D1 type in a Module file that imports the port, once for each type', () => {
    const path = 'src/worker/modules/pm25/lifecycle/handlers.ts';
    const report = check({
      [PORT]: PORT_AS_IT_IS,
      [path]:
        "import type { LifecycleHandler } from '../../../platform/outbox/handler';\n" +
        'const endAll = (db: D1Database, other: D1Database): D1PreparedStatement => db.prepare("");\n' +
        'export const handlers: LifecycleHandler[] = [];\n',
    });
    expect(report.violations).toEqual([
      { ruleId: 'DEP-009', path, message: 'names the D1 type D1Database' },
      { ruleId: 'DEP-009', path, message: 'names the D1 type D1PreparedStatement' },
    ]);
  });

  it('leaves a Module file that does not import the port, such as a repository, as it is', () => {
    const report = check({
      [PORT]: PORT_AS_IT_IS,
      'src/worker/modules/flood/events/event-repository.ts':
        'export const find = (db: D1Database) => db.prepare("SELECT 1 FROM flood_event");\n',
      'src/worker/platform/outbox/own-tables.ts':
        "import type { Statement } from './handler';\nexport class OwnTables { constructor(readonly db: D1Database) {} }\n",
    });
    expect(report.ok).toBe(true);
  });

  it('does not take a word in a comment or a text for a type', () => {
    const report = check({
      [PORT]: `/** Never D1Database. */\n${PORT_AS_IT_IS}const a = 'D1Database';\n`,
    });
    expect(report.ok).toBe(true);
  });

  it('fails closed when the port is not where the rule looks for it', () => {
    const report = check({ 'src/worker/platform/outbox/port.ts': PORT_AS_IT_IS });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual([
      `DEP-009: the checker could not run: the handler port ${PORT} is missing`,
    ]);
  });
});
