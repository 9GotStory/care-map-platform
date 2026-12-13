import type { Rule, RuleViolation } from '../harness.ts';
import { importSpecifiers, resolve } from './imports.ts';

const CLIENT = /^src\/client\/.+\.(ts|tsx)$/;

export const clientDoesNotImportWorkerRuntime: Rule = {
  id: 'DEP-008',
  adr: '0016',
  description:
    'Client code does not import Worker runtime code. A type-only import is allowed, because TypeScript erases it (OI-29).',
  check(project) {
    const violations: RuleViolation[] = [];
    for (const path of project.paths.filter((p) => CLIENT.test(p))) {
      for (const specifier of importSpecifiers(path, project.read(path), { runtimeOnly: true })) {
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

function isWorkerCode(resolved: string | undefined): boolean {
  return (
    resolved !== undefined && (resolved === 'src/worker' || resolved.startsWith('src/worker/'))
  );
}
