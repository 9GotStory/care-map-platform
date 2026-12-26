import fs from 'node:fs';
import path from 'node:path';

// What only a developer's machine and the tests may have: the Test Identity, which lets in whoever
// asks (ADR-0050), and the synthetic source with the way to start a Source Update from it. Each
// carries its name in its routes and codes, and bundling keeps it.
const TRACES = ['test-identity', 'synthetic-source'];

const outputDir = path.resolve(process.cwd(), '.cloudflare/output/v1');

if (!fs.existsSync(path.join(outputDir, 'workers/default/bundle/index.js'))) {
  console.error('Local-only code check failed: no build output found. Build first.');
  process.exit(1);
}

const found = fs
  .readdirSync(outputDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(outputDir, path.join(entry.parentPath, entry.name)))
  .flatMap((file) => {
    const content = fs.readFileSync(path.join(outputDir, file), 'utf8');
    return TRACES.filter((trace) => file.includes(trace) || content.includes(trace)).map(
      (trace) => `${file} (${trace})`,
    );
  });

if (found.length > 0) {
  console.error('Local-only code check failed: this build holds what is never deployed. Found in:');
  for (const each of found) {
    console.error(`  - ${each}`);
  }
  process.exit(1);
}

console.log('Local-only code check passed: no Test Identity and no synthetic source.');
