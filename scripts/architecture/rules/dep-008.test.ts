import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { clientDoesNotImportWorkerRuntime } from './dep-008.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [clientDoesNotImportWorkerRuntime],
    exceptions: [],
    today: '2026-12-09',
  });
}

describe('DEP-008: client code does not import Worker runtime code', () => {
  it('allows a type-only import of the Worker app type, as the Hono RPC client needs', () => {
    const report = check({
      'src/client/lib/api.ts': "import type { AppType } from '../../worker/app';\n",
      'src/worker/app.ts': 'export const app = 1;\nexport type AppType = typeof app;\n',
    });
    expect(report.ok).toBe(true);
  });

  it('catches a runtime import of Worker code from client code', () => {
    const report = check({
      'src/client/lib/api.ts': "import { app } from '../../worker/app';\n",
      'src/worker/app.ts': 'export const app = 1;\n',
    });
    expect(report.violations).toEqual([
      {
        ruleId: 'DEP-008',
        path: 'src/client/lib/api.ts',
        message: "imports Worker runtime code from '../../worker/app'",
      },
    ]);
  });

  it.each([
    ['a side-effect import', "import '../worker/setup';\n"],
    ['a dynamic import', "const m = await import('../worker/app');\n"],
    ['a re-export', "export { app } from '../worker/app';\n"],
    [
      'an import that mixes types and values',
      "import { type AppType, app } from '../worker/app';\n",
    ],
  ])('catches %s', (_label, source) => {
    const report = check({ 'src/client/feature.ts': source });
    expect(report.violations.map((v) => v.ruleId)).toEqual(['DEP-008']);
  });

  it('allows imports that are all marked as types', () => {
    const report = check({
      'src/client/feature.tsx':
        "import { type AppType } from '../worker/app';\nexport type { AppType } from '../worker/app';\n",
    });
    expect(report.ok).toBe(true);
  });

  it('does not apply to Worker or shared code', () => {
    const report = check({ 'src/shared/a.ts': "import { app } from '../worker/app';\n" });
    expect(report.ok).toBe(true);
  });
});
