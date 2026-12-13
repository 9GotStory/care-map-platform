import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { coreDoesNotDependOnFeatures } from './dep-004.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [coreDoesNotDependOnFeatures],
    exceptions: [],
    today: '2026-12-14',
  });
}

describe('DEP-004: the Core Module does not depend on any Feature Module', () => {
  it('allows a Feature Module to depend on the registry', () => {
    const report = check({
      'src/worker/modules/flood/routes.ts':
        "import { registryContractOf } from '../registry/public-contract';\n",
    });
    expect(report.ok).toBe(true);
  });

  it('catches the registry importing a Feature Module, even its Public Contract', () => {
    const report = check({
      'src/worker/modules/registry/people/person-routes.ts':
        "import type { FloodContract } from '../../flood/public-contract';\n",
    });
    expect(report.violations).toEqual([
      {
        ruleId: 'DEP-004',
        path: 'src/worker/modules/registry/people/person-routes.ts',
        message:
          "the Core Module imports the Feature Module flood through '../../flood/public-contract'",
      },
    ]);
  });
});
