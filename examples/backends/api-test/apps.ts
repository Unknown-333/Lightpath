// What the API tests start and check: the Express and Fastify apps, run with Node's type stripping.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RequestRecord } from '@lightpath-dev/api-test';

export const backends = fileURLToPath(new URL('..', import.meta.url));
/** The apps listen on 3001 (fixed in their code); run.mjs passes another port when it patched them. */
export const url = `http://127.0.0.1:${process.env.BACKENDS_PORT ?? '3001'}`;
const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
const strip = major === 22 && minor < 18 ? ['--experimental-strip-types'] : [];

export const APPS = {
  express: { command: [process.execPath, ...strip, 'express/server.ts'], route: 'express/server.ts' },
  fastify: { command: [process.execPath, ...strip, 'fastify/server.ts'], route: 'fastify/server.ts' },
};

export const order = { lines: [{ sku: 'lamp', qty: 2 }] };

/** 1-based number of the first line of `path` that holds `text`. */
export function lineOf(path: string, text: string): number {
  const n =
    readFileSync(join(backends, path), 'utf8')
      .split('\n')
      .findIndex((l) => l.includes(text)) + 1;
  if (n === 0) throw new Error(`${path} has no line with ${text}`);
  return n;
}

/** Each line, found by its text, as lit (it ran) or dark (it did not), in the request's trace. */
export function lines(record: RequestRecord | undefined, path: string, texts: readonly string[]) {
  const file = record?.trace?.files.find((f) => f.path === path);
  return Object.fromEntries(
    texts.map((text) => {
      const n = lineOf(path, text);
      return [text, file?.lines.some((l) => l.line === n) ? 'lit' : 'dark'];
    }),
  );
}
