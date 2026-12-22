import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { handlersAreGivenNoDatabase } from './dep-009.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [handlersAreGivenNoDatabase],
    exceptions: [],
    today: '2026-12-22',
  });
}

const PORT_FILE = 'src/worker/platform/outbox/handler.ts';
const PORT_AS_IT_IS =
  'export interface Statement { sql: string; binds: readonly unknown[] }\n' +
  'export interface HandlerContext { read<Row>(statement: Statement): Promise<Row[]> }\n';

describe("DEP-009: a Module's handlers are given no database, by type or by import", () => {
  it('allows the port, and a Module file that writes a handler against it', () => {
    const report = check({
      [PORT_FILE]: PORT_AS_IT_IS,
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
    const report = check({ [PORT_FILE]: source });
    expect(report.violations).toEqual([
      { ruleId: 'DEP-009', path: PORT_FILE, message: `names the D1 type ${name}` },
    ]);
  });

  it('catches a D1 type in a Module file that imports the port, once for each type', () => {
    const path = 'src/worker/modules/pm25/lifecycle/handlers.ts';
    const report = check({
      [PORT_FILE]: PORT_AS_IT_IS,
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

  it('catches a D1 type in a manifest, where a handler may be written with no import of the port', () => {
    const path = 'src/worker/modules/flood/manifest.ts';
    const report = check({
      [PORT_FILE]: PORT_AS_IT_IS,
      [path]:
        "import type { BackendModuleManifest } from '../../platform/modules/manifest';\n" +
        'const kept: { db?: D1Database } = {};\n' +
        'export const floodModule = { eventSubscriptions: [] } as unknown as BackendModuleManifest;\n',
    });
    expect(report.violations).toEqual([
      { ruleId: 'DEP-009', path, message: 'names the D1 type D1Database' },
    ]);
  });

  it.each([
    ['an import', "import { env } from 'cloudflare:workers';\n"],
    ['a type-only import', "import type { env } from 'cloudflare:workers';\n"],
    ['a dynamic import', "const { env } = await import('cloudflare:workers');\n"],
  ])("catches %s of the runtime's own modules in any Module file", (_label, source) => {
    const path = 'src/worker/modules/pm25/episodes/episode-repository.ts';
    const report = check({ [PORT_FILE]: PORT_AS_IT_IS, [path]: source });
    expect(report.violations).toEqual([
      {
        ruleId: 'DEP-009',
        path,
        message: "imports the runtime's own module 'cloudflare:workers', which holds the database",
      },
    ]);
  });

  it("allows the runtime's own modules outside the Modules, as tests and the Worker's entry use them", () => {
    const report = check({
      [PORT_FILE]: PORT_AS_IT_IS,
      'src/worker/outbox.test.ts': "import { env } from 'cloudflare:workers';\n",
      'src/worker/index.ts': "import { env } from 'cloudflare:workers';\n",
    });
    expect(report.ok).toBe(true);
  });

  it('leaves a Module file that does not import the port, such as a repository, as it is', () => {
    const report = check({
      [PORT_FILE]: PORT_AS_IT_IS,
      'src/worker/modules/flood/events/event-repository.ts':
        'export const find = (db: D1Database) => db.prepare("SELECT 1 FROM flood_event");\n',
      'src/worker/platform/outbox/own-tables.ts':
        "import type { Statement } from './handler';\nexport class OwnTables { constructor(readonly db: D1Database) {} }\n",
    });
    expect(report.ok).toBe(true);
  });

  it('does not take a word in a comment or a text for a type', () => {
    const report = check({
      [PORT_FILE]: `/** Never D1Database. */\n${PORT_AS_IT_IS}const a = 'D1Database';\n`,
    });
    expect(report.ok).toBe(true);
  });

  it('fails closed when the port is not where the rule looks for it', () => {
    const report = check({ 'src/worker/platform/outbox/port.ts': PORT_AS_IT_IS });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual([
      `DEP-009: the checker could not run: the handler port ${PORT_FILE} is missing`,
    ]);
  });
});
