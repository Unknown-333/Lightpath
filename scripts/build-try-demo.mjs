// Builds the demo app `lightpath try` runs (D-171) into packages/cli/demo/invoices, from
// examples/invoices read-only, with the README demo bug planted in the copy (markPaid() no longer
// clears the summary cache, as in scripts/e2e-invoices-fix.mjs). Nothing is installed at run time:
// - dist/: the page, built with the example's own Vite. The app's chunk carries its source map inline
//   (the browser collector reads data: maps only); React's chunk gets a small map that points every
//   line at node_modules, so traces leave it out, as they do in the dev server.
// - server/ and try-server.*: a copy of the example's server/ (planted) and packages/cli/demo-src/
//   try-server.ts (node:http instead of Express), compiled per file with tsc, with .map files.
// - src/: the page's sources, which traces and `lightpath open` read from disk (D-145, D-165).
// The CLI's prepack runs this, so every `pnpm pack` and `pnpm publish` ships a fresh copy.
//
// Usage: node scripts/build-try-demo.mjs

import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = join(import.meta.dirname, '..');
const app = join(repo, 'examples', 'invoices');
const cli = join(repo, 'packages', 'cli');
const stage = join(cli, '.try-build');
const out = join(cli, 'demo', 'invoices');
const FIX_LINE = '  summaryCache = null; // the totals changed\n';

const files = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((f) => join(dir, String(f)))
    .filter((f) => statSync(f).isFile());

rmSync(stage, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });

// 1. The page, from the example as it is (the bug is on the server).
const require = createRequire(join(app, 'package.json'));
const vite = await import(pathToFileURL(require.resolve('vite')).href);
const react = (await import(pathToFileURL(require.resolve('@vitejs/plugin-react')).href)).default;
await vite.build({
  root: app,
  configFile: false,
  logLevel: 'warn',
  base: './',
  plugins: [react()],
  build: {
    outDir: join(out, 'dist'),
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('node_modules') ? 'vendor' : undefined),
        // Function names are kept, so traces name the app's functions (App, payInvoice) as in the dev server.
        minify: { mangle: { keepNames: true } },
      },
    },
  },
});
const assets = join(out, 'dist', 'assets');
for (const js of readdirSync(assets).filter((f) => f.endsWith('.js'))) {
  const jsPath = join(assets, js);
  const mapPath = `${jsPath}.map`;
  let map;
  try {
    map = JSON.parse(readFileSync(mapPath, 'utf8'));
  } catch {
    continue;
  }
  const code = readFileSync(jsPath, 'utf8');
  if (map.sources.every((s) => s.includes('node_modules'))) {
    // React: each generated line maps to the start of one node_modules file.
    const lines = code.split('\n').length;
    map = { version: 3, sources: [map.sources[0]], names: [], mappings: Array(lines).fill('AAAA').join(';') };
  } else {
    if (map.sources.some((s) => s.includes('node_modules')))
      throw new Error(`build-try-demo: ${js} mixes app and node_modules code`);
    // The sources as the copy lays them out (../../src/App.tsx from dist/assets/), not the example's.
    map.sources = map.sources.map((s) => {
      const rel = relative(app, resolve(assets, s)).replace(/\\/g, '/');
      if (!rel.startsWith('src/')) throw new Error(`build-try-demo: ${js} maps to ${s}, outside src/`);
      return `../../${rel}`;
    });
    // Lightpath reads the app's files from disk, so the map needs no copy of them.
    delete map.sourcesContent;
  }
  const inline = `data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
  const comment = `//# sourceMappingURL=${basename(mapPath)}`;
  if (!code.includes(comment)) throw new Error(`build-try-demo: no source map comment in ${js}`);
  writeFileSync(jsPath, code.replace(comment, `//# sourceMappingURL=${inline}`));
  rmSync(mapPath);
}
// The promo film's theme (?theme=hero) points at fonts outside the example; the demo never loads it.
for (const f of readdirSync(assets).filter((f) => f.startsWith('theme-hero') || f.endsWith('.woff2')))
  rmSync(join(assets, f));
cpSync(join(app, 'src'), join(out, 'src'), {
  recursive: true,
  filter: (f) => !basename(f).startsWith('theme-hero'),
});

// 2. The server: the example's server/ with the bug planted, and the node:http wrapper, per file.
cpSync(join(app, 'server'), join(stage, 'server'), { recursive: true });
rmSync(join(stage, 'server', 'index.ts')); // Express; try-server.ts replaces it
cpSync(join(cli, 'demo-src', 'try-server.ts'), join(stage, 'try-server.ts'));
const ledger = join(stage, 'server', 'services', 'ledger.ts');
// LF only, so the line numbers match the README on every OS.
const lf = readFileSync(ledger, 'utf8').replace(/\r\n/g, '\n');
if (!lf.includes(FIX_LINE)) throw new Error(`build-try-demo: ${ledger} has no "${FIX_LINE.trim()}" to remove`);
writeFileSync(ledger, lf.replace(FIX_LINE, ''));
writeFileSync(join(stage, 'package.json'), '{ "type": "module" }\n');
const tsc = spawnSync(
  process.execPath,
  [
    join(repo, 'node_modules', 'typescript', 'bin', 'tsc'),
    ...['--target', 'es2023', '--module', 'nodenext', '--moduleResolution', 'nodenext'],
    ...['--rewriteRelativeImportExtensions', '--sourceMap', '--noCheck', '--skipLibCheck', '--ignoreConfig'],
    ...files(stage).filter((f) => f.endsWith('.ts')),
  ],
  { cwd: stage, encoding: 'utf8' },
);
if (tsc.status !== 0) throw new Error(`build-try-demo: tsc failed\n${tsc.stdout}${tsc.stderr}`);
cpSync(stage, out, { recursive: true });
rmSync(stage, { recursive: true, force: true });

const all = files(out);
const size = all.reduce((n, f) => n + statSync(f).size, 0);
console.log(`build-try-demo: ${relative(repo, out)}, ${all.length} files, ${size} bytes`);
