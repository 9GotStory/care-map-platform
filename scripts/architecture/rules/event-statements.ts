import ts from 'typescript';

/** How the Declaration rules about Domain Events read them: each place a file states one. */

const SOURCE = /^src\/.+\.ts$/;

/** Tests and the test Modules state what a test needs refused. */
const TEST = /\.test\.ts$|^src\/worker\/test\//;

/** Whether a file is one whose events are the product's own. */
export const mayStateEvents = (path: string): boolean => SOURCE.test(path) && !TEST.test(path);

/** An object that states an event: its type as a word written out, with a version or a schema. */
export interface StatedEvent {
  eventType: string;
  statement: ts.ObjectLiteralExpression;
  /** What each constant the file declares at its top is, by its name. */
  constants: ReadonlyMap<string, ts.Expression>;
}

/** The expression itself, without `as const`, `satisfies` or brackets around it. */
export function unwrap(node: ts.Expression): ts.Expression {
  let inner = node;
  while (
    ts.isAsExpression(inner) ||
    ts.isSatisfiesExpression(inner) ||
    ts.isParenthesizedExpression(inner)
  ) {
    inner = inner.expression;
  }
  return inner;
}

/** The name a property is written under, plain or in quotes. */
export const nameOf = (name: ts.PropertyName): string | undefined =>
  ts.isIdentifier(name) || ts.isStringLiteralLike(name) ? name.text : undefined;

/** What an object gives a property, where it is written as `name: value`. */
export function property(
  object: ts.ObjectLiteralExpression,
  name: string,
): ts.Expression | undefined {
  for (const member of object.properties) {
    if (ts.isPropertyAssignment(member) && nameOf(member.name) === name) {
      return unwrap(member.initializer);
    }
  }
  return undefined;
}

/** The word an expression writes out, if it is one. */
export const wordOf = (node: ts.Expression | undefined): string | undefined =>
  node && ts.isStringLiteralLike(node) ? node.text : undefined;

/**
 * Every event a file states. A subscription or a Lifecycle cause names a type with neither a
 * version nor a schema, and states nothing.
 */
export function statedEvents(path: string, text: string): StatedEvent[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  // A constant inside a function is another of the same name, and is not what a declaration means.
  const constants = new Map<string, ts.Expression>();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (ts.isIdentifier(name) && initializer) constants.set(name.text, unwrap(initializer));
    }
  }
  const statements: { eventType: string; statement: ts.ObjectLiteralExpression }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node)) {
      const eventType = wordOf(property(node, 'eventType'));
      const states = property(node, 'schemaVersion') ?? property(node, 'payloadSchema');
      if (eventType !== undefined && states) statements.push({ eventType, statement: node });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return statements.map((stated) => ({ ...stated, constants }));
}
