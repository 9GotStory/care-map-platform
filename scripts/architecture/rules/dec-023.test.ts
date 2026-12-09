import { describe, expect, it } from 'vitest';
import { verifyArchitecture } from '../harness.ts';
import { artifactProtection } from './dec-023.ts';

function violationsFor(path: string) {
  return verifyArchitecture({
    project: { [path]: '' },
    rules: [artifactProtection],
    exceptions: [],
    today: '2026-12-09',
  }).violations.map((v) => v.path);
}

describe('DEC-023: the artifact protection gate', () => {
  it.each([
    '.playwright-mcp/page-2026-08-13.yml',
    '.playwright-mcp/page-2026-08-13.png',
    '.playwright-cli/session.json',
    '.impeccable/design.json',
    'test-results/trace.zip',
    'playwright-report/index.html',
    'backup/care-map.sqlite',
    'exports/dump.sql',
    'logs/worker.log',
    '.env',
    '.env.production',
    '.dev.vars',
    'data/patients.csv',
    'data/patients.xlsx',
    'secrets/key.pem',
  ])('rejects %s', (path) => {
    expect(violationsFor(path)).toEqual([path]);
  });

  it.each([
    'migrations/0001_registry.sql',
    '.env.example',
    '.dev.vars.example',
    'docs/design/specimen/fonts/Sarabun-Regular.ttf',
    'docs/design/flood-map.png',
    'src/worker/test/fixtures/synthetic/persons.csv',
    'pnpm-lock.yaml',
  ])('allows %s', (path) => {
    expect(violationsFor(path)).toEqual([]);
  });
});
