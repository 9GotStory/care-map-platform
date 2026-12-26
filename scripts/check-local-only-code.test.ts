// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkScript = path.join(repoRoot, 'scripts', 'check-local-only-code.mjs');
const WORKER = 'workers/default/bundle/index.js';
const PAGE = 'workers/default/assets/assets/index-abc123.js';

const tempDirs: string[] = [];

/** A project whose last build put these files in the output. */
function createProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-local-only-code-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, '.cloudflare/output/v1', name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}

function runCheck(cwd: string) {
  return spawnSync(process.execPath, [checkScript], { cwd, encoding: 'utf8' });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('check-local-only-code.mjs', () => {
  it('passes for a build with neither the Test Identity nor the synthetic source', () => {
    const result = runCheck(createProject({ [WORKER]: 'export default app', [PAGE]: 'render()' }));

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.each([
    ['the Worker holds the Test Identity', WORKER, 'route("/test-identity/sign-in")'],
    ['the page holds the Test Identity', PAGE, 'route("/test-identity/sign-in")'],
    ['the Worker can start a Source Update', WORKER, 'route("/synthetic-source/update")'],
  ])('fails and names the file when %s', (_what, file, code) => {
    const result = runCheck(
      createProject({
        [WORKER]: 'export default app',
        [PAGE]: 'render()',
        [file]: code,
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(file);
  });

  it('fails when there is no built Worker to look at', () => {
    const result = runCheck(createProject({}));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('no build output');
  });

  // What the check looks for must be in the code it guards, or it would pass whatever is built.
  it.each([
    'src/worker/test-identity.ts',
    'src/client/features/test-identity/queries.ts',
    'src/worker/synthetic-thaiphc.ts',
  ])('recognises %s', (source) => {
    const content = fs.readFileSync(path.join(repoRoot, source), 'utf8');
    const code = content.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$|^import .*$/gm, '');

    expect(runCheck(createProject({ [WORKER]: code })).status).toBe(1);
  });
});
