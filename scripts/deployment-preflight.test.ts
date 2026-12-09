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

function createTempWorkspace(wranglerContent: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-preflight-test-'));
  tempDirs.push(dir);
  fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), wranglerContent, 'utf8');
  return dir;
}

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

  it('fails fast on placeholder D1 bindings for staging and production', () => {
    const dir = createTempWorkspace(`{
      "env": {
        "staging": {
          "d1_databases": [
            {
              "binding": "DB",
              "database_name": "REPLACE_WITH_STAGING_D1_NAME",
              "database_id": "REPLACE_WITH_STAGING_D1_ID"
            }
          ]
        },
        "production": {
          "d1_databases": [
            {
              "binding": "DB",
              "database_name": "REPLACE_WITH_PRODUCTION_D1_NAME",
              "database_id": "REPLACE_WITH_PRODUCTION_D1_ID"
            }
          ]
        }
      }
    }`);

    for (const env of ['staging', 'production']) {
      const result = runPreflight([env], dir);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`Deployment Preflight failed for "${env}"`);
      expect(result.stderr).toContain('still contains a placeholder');
      expect(result.stderr).toContain('not bound to a real D1 database');
    }
  });

  it('rejects the local dummy D1 database_id in staging/production', () => {
    const dir = createTempWorkspace(`{
      // JSONC comment should be stripped cleanly
      "env": {
        "staging": {
          "d1_databases": [
            {
              "binding": "DB",
              "database_name": "my-app-staging",
              "database_id": "00000000-0000-0000-0000-000000000000",
            },
          ],
        },
      },
    }`);

    const result = runPreflight(['staging'], dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('not bound to a real D1 database');
  });

  it('passes when target environment has real D1 bindings (with JSONC comments and trailing commas)', () => {
    const dir = createTempWorkspace(`{
      // Connected Project fixture
      "env": {
        "production": {
          "d1_databases": [
            {
              "binding": "DB",
              "database_name": "my-app-prod-db",
              "database_id": "11111111-2222-3333-4444-555555555555",
            },
          ],
        },
      },
    }`);

    const result = runPreflight(['production'], dir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Deployment Preflight passed for "production"');
  });
});
