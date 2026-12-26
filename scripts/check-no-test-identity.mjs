import fs from 'node:fs';
import path from 'node:path';

// The Test Identity lets in whoever asks, so no deployed build may contain it (ADR-0050).
// Its routes and its cookie carry this name in the Worker and in the page, and bundling keeps it.
const TRACE = 'test-identity';

const outputDir = path.resolve(process.cwd(), '.cloudflare/output/v1');

if (!fs.existsSync(path.join(outputDir, 'workers/default/bundle/index.js'))) {
  console.error('Test Identity check failed: no build output found. Build first.');
  process.exit(1);
}

const found = fs
  .readdirSync(outputDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(outputDir, path.join(entry.parentPath, entry.name)))
  .filter(
    (file) =>
      file.includes(TRACE) || fs.readFileSync(path.join(outputDir, file), 'utf8').includes(TRACE),
  );

if (found.length > 0) {
  console.error('Test Identity check failed: this build would let in whoever asks. Found in:');
  for (const file of found) {
    console.error(`  - ${file}`);
  }
  process.exit(1);
}

console.log('Test Identity check passed: the build does not contain it.');
