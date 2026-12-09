import fs from 'node:fs';
import path from 'node:path';

const targetEnv = process.argv[2];
if (targetEnv !== 'staging' && targetEnv !== 'production') {
  console.error('Usage: node scripts/deployment-preflight.mjs <staging|production>');
  process.exit(1);
}

const wranglerPath = path.resolve(process.cwd(), 'wrangler.jsonc');
const raw = fs.readFileSync(wranglerPath, 'utf8');
// Strip single-line comments and trailing commas for JSONC parsing.
const cleaned = raw.replace(/^\s*\/\/.*$/gm, '').replace(/,\s*([}\]])/g, '$1');

const config = JSON.parse(cleaned);
const envConfig = config?.env?.[targetEnv];

if (!envConfig) {
  console.error(`Deployment Preflight failed: missing env.${targetEnv} in wrangler.jsonc`);
  process.exit(1);
}

const errors = [];
const d1List = envConfig.d1_databases ?? [];

if (d1List.length === 0) {
  errors.push(`env.${targetEnv}.d1_databases must declare at least one D1 binding.`);
}

for (const db of d1List) {
  if (!db.database_name || String(db.database_name).includes('REPLACE_WITH_')) {
    errors.push(
      `env.${targetEnv}.d1_databases[${db.binding}].database_name still contains a placeholder.`,
    );
  }
  if (
    !db.database_id ||
    String(db.database_id).includes('REPLACE_WITH_') ||
    db.database_id === '00000000-0000-0000-0000-000000000000'
  ) {
    errors.push(
      `env.${targetEnv}.d1_databases[${db.binding}].database_id is not bound to a real D1 database.`,
    );
  }
}

if (errors.length > 0) {
  console.error(`Deployment Preflight failed for "${targetEnv}":`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  console.error('See docs/deployment.md to promote this Base Template into a Connected Project.');
  process.exit(1);
}

console.log(`Deployment Preflight passed for "${targetEnv}".`);
