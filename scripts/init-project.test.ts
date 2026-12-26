// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const initScript = path.join(repoRoot, 'scripts', 'init-project.mjs');
const projectFiles = ['package.json', 'cloudflare.config.ts'] as const;

// Fixtures keep these tests independent of the Worker names a project chooses later.
const fixtures: Record<(typeof projectFiles)[number], string> = {
  'package.json': `{
  "name": "starter",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "init:project": "node scripts/init-project.mjs"
  }
}
`,
  'cloudflare.config.ts': `import { defineConfig } from 'cf/config';

export default defineConfig((ctx) => {
  switch (ctx.mode) {
    case 'staging':
      return worker('starter-staging', 'staging', { name: 'db-staging', id: 'staging-id' });
    case 'prod':
      return worker('starter-production', 'production', { name: 'db-production', id: 'prod-id' });
    default:
      return worker('starter-local', 'local', { name: 'db-local', id: 'local-id' });
  }
});
`,
};

const templateWorkerNames = [
  'react-cf-d1-starter-local',
  'react-cf-d1-starter-staging',
  'react-cf-d1-starter-production',
];
const realConfig = fs.readFileSync(path.join(repoRoot, 'cloudflare.config.ts'), 'utf8');
const hasTemplateWorkerNames = templateWorkerNames.every((name) => realConfig.includes(name));

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'init-project-test-'));
  tempDirs.push(dir);
  return dir;
}

function createProject(): string {
  const dir = createTempDir();
  for (const file of projectFiles) {
    fs.writeFileSync(path.join(dir, file), fixtures[file]);
  }
  return dir;
}

function runInit(args: string[], cwd: string) {
  return spawnSync(process.execPath, [initScript, ...args], { cwd, encoding: 'utf8' });
}

function read(dir: string, file: string): string {
  return fs.readFileSync(path.join(dir, file), 'utf8');
}

function workerNames(dir: string): string[] {
  return [...read(dir, 'cloudflare.config.ts').matchAll(/worker\('([^']+)'/g)].map(
    (match) => match[1] ?? '',
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('init-project.mjs', () => {
  it('renames the package and the Worker of every environment', () => {
    const dir = createProject();

    const result = runInit(['clinic-queue'], dir);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);

    expect(JSON.parse(read(dir, 'package.json')).name).toBe('clinic-queue');
    expect(workerNames(dir)).toEqual([
      'clinic-queue-staging',
      'clinic-queue-production',
      'clinic-queue-local',
    ]);
  });

  it('changes nothing else in either file', () => {
    const dir = createProject();
    runInit(['clinic-queue'], dir);

    for (const file of projectFiles) {
      const original = fixtures[file].split('\n');
      const changed = read(dir, file).split('\n');
      expect(changed).toHaveLength(original.length);
      const differing = changed.filter((line, index) => line !== original[index]);
      expect(differing.length).toBeGreaterThan(0);
      expect(differing.every((line) => line.includes('clinic-queue'))).toBe(true);
    }
  });

  it('can rename a project that was already renamed', () => {
    const dir = createProject();
    runInit(['clinic-queue'], dir);

    const result = runInit(['clinic-queue-v2'], dir);
    expect(result.status).toBe(0);
    expect(JSON.parse(read(dir, 'package.json')).name).toBe('clinic-queue-v2');
    expect(workerNames(dir)).toContain('clinic-queue-v2-production');
  });

  it.each([
    ['no name', []],
    ['uppercase letters', ['ClinicQueue']],
    ['spaces', ['clinic queue']],
    ['a leading digit', ['1clinic']],
    ['a trailing hyphen', ['clinic-']],
    ['more than 52 characters', ['a'.repeat(53)]],
  ])('rejects %s and leaves the files untouched', (_label, args) => {
    const dir = createProject();

    const result = runInit(args, dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Usage: pnpm init:project <name>');
    for (const file of projectFiles) {
      expect(read(dir, file)).toBe(fixtures[file]);
    }
  });

  it('stops without writing when the Worker names are not where it expects them', () => {
    const dir = createProject();
    fs.writeFileSync(path.join(dir, 'cloudflare.config.ts'), 'export default {};\n');

    const result = runInit(['clinic-queue'], dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('cloudflare.config.ts');
    expect(read(dir, 'package.json')).toBe(fixtures['package.json']);
  });

  // Only while the Base Template names are in place: a project that picks its own Worker names
  // no longer has to fit this one-time script.
  it.runIf(hasTemplateWorkerNames)(
    'still fits the real package.json and cloudflare.config.ts of the Base Template',
    () => {
      const dir = createTempDir();
      for (const file of projectFiles) {
        fs.copyFileSync(path.join(repoRoot, file), path.join(dir, file));
      }

      const result = runInit(['clinic-queue'], dir);
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);

      expect(JSON.parse(read(dir, 'package.json')).name).toBe('clinic-queue');
      expect(workerNames(dir).sort()).toEqual([
        'clinic-queue-local',
        'clinic-queue-production',
        'clinic-queue-staging',
      ]);
    },
  );
});
