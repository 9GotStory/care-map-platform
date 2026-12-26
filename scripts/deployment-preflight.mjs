import fs from 'node:fs';
import path from 'node:path';

const MODES = { staging: 'staging', production: 'prod' };
const DUMMY_D1_IDS = [
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-4000-8000-000000000000', // Local ID in cloudflare.config.ts.
];

const targetEnv = process.argv[2];
if (targetEnv !== 'staging' && targetEnv !== 'production') {
  console.error('Usage: node scripts/deployment-preflight.mjs <staging|production>');
  process.exit(1);
}

// Check the build output, because it is exactly what `cf deploy --prebuilt` uploads.
const outputDir = path.resolve(process.cwd(), '.cloudflare/output/v1');
const configPath = path.join(outputDir, 'config.json');
const workerConfigPath = path.join(outputDir, 'workers/default/worker.config.json');

if (!fs.existsSync(configPath) || !fs.existsSync(workerConfigPath)) {
  console.error(
    `Deployment Preflight failed: no build output found. Run "pnpm preflight:${targetEnv}", which builds first.`,
  );
  process.exit(1);
}

const mode = JSON.parse(fs.readFileSync(configPath, 'utf8')).buildContext?.mode;
const env = JSON.parse(fs.readFileSync(workerConfigPath, 'utf8')).env ?? {};
const databases = Object.entries(env).filter(([, binding]) => binding.type === 'd1');

const errors = [];

if (mode !== MODES[targetEnv]) {
  errors.push(`The output was built with mode "${mode}", expected "${MODES[targetEnv]}".`);
}

if (databases.length === 0) {
  errors.push('cloudflare.config.ts must declare at least one D1 binding for this mode.');
}

for (const [binding, { name, id }] of databases) {
  if (!name || name.includes('REPLACE_WITH_')) {
    errors.push(`D1 binding ${binding}: name is missing or still contains a placeholder.`);
  }
  if (!id || id.includes('REPLACE_WITH_') || DUMMY_D1_IDS.includes(id)) {
    errors.push(`D1 binding ${binding}: id is not bound to a real D1 database.`);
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
