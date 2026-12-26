import fs from 'node:fs';
import path from 'node:path';

// A Worker name must fit a 63-character DNS label; the longest suffix is "-production".
const MAX_NAME_LENGTH = 52;
const NAME_PATTERN = /^[a-z]([a-z0-9-]*[a-z0-9])?$/;
const ENVIRONMENTS = ['local', 'staging', 'production'];

const name = process.argv[2];
if (!name || !NAME_PATTERN.test(name) || name.length > MAX_NAME_LENGTH) {
  console.error('Usage: pnpm init:project <name>');
  console.error(
    `<name> must start with a lowercase letter, use only lowercase letters, digits and hyphens, end with a letter or digit, and be at most ${MAX_NAME_LENGTH} characters.`,
  );
  process.exit(1);
}

const packagePath = path.resolve(process.cwd(), 'package.json');
const configPath = path.resolve(process.cwd(), 'cloudflare.config.ts');

const packageNamePattern = /^(\s*"name":\s*")[^"]*(")/m;
const workerNamePattern = /(worker\(')[a-z0-9-]+-(local|staging|production)(')/g;

const packageJson = fs.readFileSync(packagePath, 'utf8');
const config = fs.readFileSync(configPath, 'utf8');

// Check both files before writing either, so a failure never leaves the project half renamed.
const found = [...config.matchAll(workerNamePattern)].map((match) => match[2]).sort();
if (found.join() !== [...ENVIRONMENTS].sort().join()) {
  console.error(
    'init:project failed: cloudflare.config.ts must contain exactly one worker(...) name ending in each of -local, -staging and -production.',
  );
  process.exit(1);
}
if (!packageNamePattern.test(packageJson)) {
  console.error('init:project failed: package.json has no "name" field.');
  process.exit(1);
}

fs.writeFileSync(packagePath, packageJson.replace(packageNamePattern, `$1${name}$2`));
fs.writeFileSync(configPath, config.replace(workerNamePattern, `$1${name}-$2$3`));

console.log(`Renamed the project to "${name}":`);
console.log(`  - package.json name: ${name}`);
for (const environment of ENVIRONMENTS) {
  console.log(`  - Worker (${environment}): ${name}-${environment}`);
}
console.log('Next: run "pnpm verify".');
