import { posix } from 'node:path';
import ts from 'typescript';
import type { Rule, RuleViolation } from '../harness.ts';

const CLIENT = /^src\/client\/.+\.(ts|tsx)$/;
const ALIASES: ReadonlyArray<[prefix: string, target: string]> = [
  ['@/', 'src/client/'],
  ['@shared/', 'src/shared/'],
];

export const clientDoesNotImportWorkerRuntime: Rule = {
  id: 'DEP-008',
  adr: '0016',
  description:
    'Client code does not import Worker runtime code. A type-only import is allowed, because TypeScript erases it (OI-29).',
  check(project) {
    const violations: RuleViolation[] = [];
    for (const path of project.paths.filter((p) => CLIENT.test(p))) {
      for (const specifier of runtimeSpecifiers(path, project.read(path))) {
        if (isWorkerCode(resolve(path, specifier))) {
          violations.push({ path, message: `imports Worker runtime code from '${specifier}'` });
        }
      }
    }
    return violations;
  },
  examples: {
    valid: { 'src/client/lib/api.ts': "import type { AppType } from '../../worker/app';\n" },
    violation: { 'src/client/lib/api.ts': "import { app } from '../../worker/app';\n" },
  },
};

function resolve(from: string, specifier: string): string | undefined {
  if (specifier.startsWith('.')) {
    return posix.normalize(posix.join(posix.dirname(from), specifier));
  }
  for (const [prefix, target] of ALIASES) {
    if (specifier.startsWith(prefix)) return target + specifier.slice(prefix.length);
  }
  return undefined;
}

function isWorkerCode(resolved: string | undefined): boolean {
  return (
    resolved !== undefined && (resolved === 'src/worker' || resolved.startsWith('src/worker/'))
  );
}

/** Module specifiers that survive compilation: everything except type-only imports and exports. */
function runtimeSpecifiers(path: string, text: string): string[] {
  const kind = path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, kind);
  const found: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!isTypeOnlyImport(node.importClause)) found.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (!isTypeOnlyExport(node)) found.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      found.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node) && isImportOrRequire(node)) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) found.push(argument.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function isTypeOnlyImport(clause: ts.ImportClause | undefined): boolean {
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const bindings = clause.namedBindings;
  return (
    clause.name === undefined &&
    bindings !== undefined &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly)
  );
}

function isTypeOnlyExport(node: ts.ExportDeclaration): boolean {
  if (node.isTypeOnly) return true;
  const clause = node.exportClause;
  return (
    clause !== undefined &&
    ts.isNamedExports(clause) &&
    clause.elements.length > 0 &&
    clause.elements.every((element) => element.isTypeOnly)
  );
}

function isImportOrRequire(node: ts.CallExpression): boolean {
  return (
    node.expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(node.expression) && node.expression.text === 'require')
  );
}
