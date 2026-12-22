import ts from 'typescript';
import type { Rule, RuleViolation } from '../harness.ts';
import { importSpecifiers, resolve } from './imports.ts';

/** The port a Module's event and lifecycle handlers are written against. */
const PORT = 'src/worker/platform/outbox/handler';
const PORT_FILE = `${PORT}.ts`;

/** Where a Module declares its handlers, which may be written there with no import of the port. */
const MANIFEST_TYPE = 'src/worker/platform/modules/manifest';

/** A file inside one Module's folder. */
const MODULE_FILE = /^src\/worker\/modules\/[^/]+\/.+\.ts$/;

/** The runtime's own modules, such as `cloudflare:workers`, whose `env` holds the database. */
const RUNTIME_MODULE = /^cloudflare:/;

/** The runtime's database types, such as `D1Database` and `D1PreparedStatement`. */
const D1_TYPE = /^D1[A-Z]/;

/** Each D1 type the file names in its code, once, in order of name. */
function d1TypesNamed(path: string, text: string): string[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const found = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && D1_TYPE.test(node.text)) found.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...found].sort();
}

export const handlersAreGivenNoDatabase: Rule = {
  id: 'DEP-009',
  adr: '0012',
  description:
    "The port a Module's event and lifecycle handlers are written against names no D1 type, and neither does a Module file that imports it or the manifest type. No Module file imports the runtime's own modules.",
  check(project) {
    // A port that moved would otherwise leave the rule passing with nothing to check.
    if (!project.paths.includes(PORT_FILE)) {
      throw new Error(`the handler port ${PORT_FILE} is missing`);
    }
    const violations: RuleViolation[] = [];
    const namesNoD1Type = (path: string) => {
      for (const name of d1TypesNamed(path, project.read(path))) {
        violations.push({ path, message: `names the D1 type ${name}` });
      }
    };
    namesNoD1Type(PORT_FILE);
    for (const path of project.paths.filter((one) => MODULE_FILE.test(one))) {
      const imported = importSpecifiers(path, project.read(path), { runtimeOnly: false });
      // Handed no database, a handler could still take it from the runtime itself.
      for (const specifier of imported.filter((one) => RUNTIME_MODULE.test(one))) {
        violations.push({
          path,
          message: `imports the runtime's own module '${specifier}', which holds the database`,
        });
      }
      const resolved = imported.map((specifier) => resolve(path, specifier));
      if (resolved.includes(PORT) || resolved.includes(MANIFEST_TYPE)) namesNoD1Type(path);
    }
    return violations;
  },
  examples: {
    valid: {
      [PORT_FILE]:
        'export interface HandlerContext { read<Row>(statement: { sql: string }): Promise<Row[]> }\n',
    },
    violation: {
      [PORT_FILE]: 'export interface HandlerContext { db: D1Database }\n',
    },
  },
};
