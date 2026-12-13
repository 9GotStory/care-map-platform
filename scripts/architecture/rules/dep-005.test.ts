import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { featuresDoNotDependOnEachOther } from './dep-005.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [featuresDoNotDependOnEachOther],
    exceptions: [],
    today: '2026-12-14',
  });
}

describe('DEP-005: Feature Modules do not depend on each other', () => {
  it('allows a Feature Module to depend on the registry and on itself', () => {
    const report = check({
      'src/worker/modules/flood/routes.ts':
        "import { registryContractOf } from '../registry/public-contract';\nimport { x } from './x';\n",
    });
    expect(report.ok).toBe(true);
  });

  it('catches a Feature Module importing another, even its Public Contract', () => {
    const report = check({
      'src/worker/modules/pm25/routes.ts':
        "import { floodContractOf } from '../flood/public-contract';\n",
    });
    expect(report.violations).toEqual([
      {
        ruleId: 'DEP-005',
        path: 'src/worker/modules/pm25/routes.ts',
        message:
          "the Feature Module pm25 imports the Feature Module flood through '../flood/public-contract'",
      },
    ]);
  });
});
