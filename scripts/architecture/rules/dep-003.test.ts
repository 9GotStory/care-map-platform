import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { onlyThroughPublicContract } from './dep-003.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [onlyThroughPublicContract],
    exceptions: [],
    today: '2026-12-14',
  });
}

describe('DEP-003: a Module is used from outside only through its Public Contract', () => {
  it("allows a Module to import another Module's Public Contract", () => {
    const report = check({
      'src/worker/modules/flood/routes.ts':
        "import { registryContractOf } from '../registry/public-contract';\n",
    });
    expect(report.ok).toBe(true);
  });

  it("catches an import of another Module's repository", () => {
    const report = check({
      'src/worker/modules/flood/routes.ts':
        "import { findPerson } from '../registry/people/person-repository';\n",
    });
    expect(report.violations).toEqual([
      {
        ruleId: 'DEP-003',
        path: 'src/worker/modules/flood/routes.ts',
        message:
          "imports '../registry/people/person-repository' from inside registry instead of its Public Contract",
      },
    ]);
  });

  it.each([
    [
      'a type-only import',
      "import type { PersonRow } from '../registry/people/person-repository';\n",
    ],
    ['a re-export', "export { REGISTRY_PERMISSIONS } from '../registry/permissions';\n"],
    ['a dynamic import', "const m = await import('../registry/manifest');\n"],
    ['an import of the Module folder itself', "import * as registry from '../registry';\n"],
  ])('catches %s', (_label, source) => {
    const report = check({ 'src/worker/modules/flood/routes.ts': source });
    expect(report.violations.map((v) => v.ruleId)).toEqual(['DEP-003']);
  });

  it("allows a Module's own files, and code outside the Modules, such as the composition root", () => {
    const report = check({
      'src/worker/modules/registry/manifest.ts':
        "import { personRoutes } from './people/person-routes';\n",
      'src/worker/modules/index.ts': "import { registryModule } from './registry/manifest';\n",
      'src/worker/app.ts': "import { MODULES } from './modules';\n",
    });
    expect(report.ok).toBe(true);
  });
});
