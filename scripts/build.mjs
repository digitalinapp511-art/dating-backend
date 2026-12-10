import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');

const tscCandidates = [
  path.join(serverRoot, 'node_modules', 'typescript', 'bin', 'tsc'),
  path.resolve(serverRoot, '..', 'node_modules', 'typescript', 'bin', 'tsc'),
];

const tscPath = tscCandidates.find((p) => fs.existsSync(p));

if (tscPath) {
  execFileSync(process.execPath, [tscPath, '-p', path.join(serverRoot, 'tsconfig.json')], {
    cwd: serverRoot,
    stdio: 'inherit',
  });
} else {
  const prebuiltEntry = path.join(serverRoot, 'dist', 'index.js');
  if (fs.existsSync(prebuiltEntry)) {
    console.log('[build] TypeScript not installed in production; using prebuilt dist/index.js');
  } else {
    console.error('[build] TypeScript compiler not found and dist/index.js is missing.');
    process.exit(1);
  }
}
