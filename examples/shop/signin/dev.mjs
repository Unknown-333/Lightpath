// The shop behind a sign-in page (D-163): the shop's API and Vite with signin/vite.config.mjs.
// Run it from examples/shop: node signin/dev.mjs
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const vitePkgPath = require.resolve('vite/package.json');
const vitePkg = JSON.parse(readFileSync(vitePkgPath, 'utf8'));
const viteBin = join(dirname(vitePkgPath), typeof vitePkg.bin === 'string' ? vitePkg.bin : vitePkg.bin.vite);

const [major, minor] = process.versions.node.split('.').map(Number);
const stripFlag = major === 22 && minor < 18 ? ['--experimental-strip-types'] : [];

const children = [
  spawn(process.execPath, [...stripFlag, 'server/index.ts'], { stdio: 'inherit' }),
  spawn(process.execPath, [viteBin, '--config', 'signin/vite.config.mjs'], { stdio: 'inherit' }),
];

const stop = () => {
  for (const child of children) child.kill();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of children) {
  child.on('exit', (code) => {
    stop();
    process.exitCode = code ?? 0;
  });
}
