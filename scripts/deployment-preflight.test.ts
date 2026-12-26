// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const preflightScript = path.join(repoRoot, 'scripts', 'deployment-preflight.mjs');

const tempDirs: string[] = [];

interface BuildOutputFixture {
  mode: string;
  env: Record<string, unknown>;
}

function createBuildOutput({ mode, env }: BuildOutputFixture): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-preflight-test-'));
  tempDirs.push(dir);
  const outputDir = path.join(dir, '.cloudflare', 'output', 'v1');
  const workerDir = path.join(outputDir, 'workers', 'default');
  fs.mkdirSync(workerDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'config.json'), JSON.stringify({ buildContext: { mode } }));
  fs.writeFileSync(path.join(workerDir, 'worker.config.json'), JSON.stringify({ env }));
  return dir;
}

function d1Binding(name: string, id: string) {
  return { DB: { type: 'd1', name, id } };
}

const realD1 = d1Binding('my-app-db', '11111111-2222-4333-8444-555555555555');

function runPreflight(args: string[], cwd: string) {
  return spawnSync(process.execPath, [preflightScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('deployment-preflight.mjs', () => {
  it('fails fast on invalid or missing target environment', () => {
    const result = runPreflight([], repoRoot);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Usage: node scripts/deployment-preflight.mjs');
  });

  it('explains how to build when there is no build output', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-preflight-test-'));
    tempDirs.push(dir);

    const result = runPreflight(['staging'], dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('pnpm preflight:staging');
  });

  it.each([
    ['staging', 'staging', 'STAGING'],
    ['production', 'prod', 'PRODUCTION'],
  ])('rejects placeholder D1 bindings for %s', (target, mode, label) => {
    const dir = createBuildOutput({
      mode,
      env: d1Binding(`REPLACE_WITH_${label}_D1_NAME`, `REPLACE_WITH_${label}_D1_ID`),
    });

    const result = runPreflight([target], dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Deployment Preflight failed for "${target}"`);
    expect(result.stderr).toContain('still contains a placeholder');
    expect(result.stderr).toContain('not bound to a real D1 database');
  });

  it.each(['00000000-0000-4000-8000-000000000000', '00000000-0000-0000-0000-000000000000', ''])(
    'rejects the dummy or empty D1 ID "%s"',
    (id) => {
      const dir = createBuildOutput({ mode: 'staging', env: d1Binding('my-app-db', id) });

      const result = runPreflight(['staging'], dir);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('not bound to a real D1 database');
    },
  );

  it('rejects an environment without a D1 binding', () => {
    const dir = createBuildOutput({
      mode: 'staging',
      env: { APP_ENV: { type: 'text', value: 'staging' } },
    });

    const result = runPreflight(['staging'], dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('at least one D1 binding');
  });

  it.each([
    ['staging', 'prod'],
    ['production', 'staging'],
    ['production', 'production'],
  ])('rejects a %s deployment built with mode "%s"', (target, mode) => {
    const result = runPreflight([target], createBuildOutput({ mode, env: realD1 }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`built with mode "${mode}"`);
  });

  it.each([
    ['staging', 'staging'],
    ['production', 'prod'],
  ])('passes for %s when the build has the right mode and a real D1 binding', (target, mode) => {
    const result = runPreflight([target], createBuildOutput({ mode, env: realD1 }));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Deployment Preflight passed for "${target}"`);
  });
});
