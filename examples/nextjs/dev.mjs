// Starts `next dev` on PORT (default 7800). `node dev.mjs` uses Turbopack, Next 16's default;
// `node dev.mjs --webpack` uses webpack. The bin is run with this Node, so the same command works in
// PowerShell, cmd and POSIX shells, and NODE_OPTIONS from `lightpath dev` reaches it.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const pkg = require.resolve('next/package.json');
const bin = join(dirname(pkg), JSON.parse(readFileSync(pkg, 'utf8')).bin.next);
const port = process.env.PORT || '7800';
const args = [bin, 'dev', '-p', port, '-H', '127.0.0.1', ...process.argv.slice(2)];

const child = spawn(process.execPath, args, { stdio: 'inherit' });
const stop = () => child.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => {
  process.exitCode = code ?? 0;
});
