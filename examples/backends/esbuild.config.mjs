// Bundles the Fastify app with esbuild, the way many Node projects ship a server: one ESM file with
// every dependency inside and an external .map next to it. Run: node esbuild.config.mjs
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const options = {
  entryPoints: ['fastify/server.ts'],
  outfile: 'dist/esbuild/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  logLevel: 'warning',
  // Fastify is CommonJS; its require() calls need a real require inside an ESM bundle.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await build(options);
