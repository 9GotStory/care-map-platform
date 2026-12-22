import ts from 'typescript';
import type { Rule, RuleViolation } from '../harness.ts';
import { importSpecifiers, resolve } from './imports.ts';

/** The port a Module's event and lifecycle handlers are written against. */
const PORT = 'src/worker/platform/outbox/handler';
const PORT_FILE = `${PORT}.ts`;

const MODULE_FILE = /^src\/worker\/modules\/.+\.ts$/;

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

export const handlerPortNamesNoD1Type: Rule = {
  id: 'DEP-009',
  adr: '0012',
  description:
    "The port a Module's event and lifecycle handlers are written against names no D1 type, and neither does a Module file that imports it.",
  check(project) {
    // A port that moved would otherwise leave the rule passing with nothing to check.
    if (!project.paths.includes(PORT_FILE)) {
      throw new Error(`the handler port ${PORT_FILE} is missing`);
    }
    const writtenAgainstThePort = project.paths.filter(
      (path) =>
        MODULE_FILE.test(path) &&
        importSpecifiers(path, project.read(path), { runtimeOnly: false }).some(
          (specifier) => resolve(path, specifier) === PORT,
        ),
    );
    return [PORT_FILE, ...writtenAgainstThePort].flatMap((path) =>
      d1TypesNamed(path, project.read(path)).map((name): RuleViolation => ({
        path,
        message: `names the D1 type ${name}`,
      })),
    );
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
