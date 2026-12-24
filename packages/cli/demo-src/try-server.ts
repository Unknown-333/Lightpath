// The server of the `lightpath try` demo (D-171): examples/invoices' own route functions on node:http
// instead of Express, so it runs with no install, plus the built page from dist/ on the same origin.
// scripts/build-try-demo.mjs compiles it next to a copy of examples/invoices/server.
// It listens on 127.0.0.1 only, on $PORT or a free port, and prints its URL for `lightpath dev`.
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { Request, Response } from 'express';
import { listInvoices, payInvoice } from './server/routes/invoices.ts';

const dist = join(import.meta.dirname, 'dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

/** The two parts of Express's response the routes use: `status()` and `json()`. */
function jsonReply(res: ServerResponse): Response {
  const reply = {
    status(code: number) {
      res.statusCode = code;
      return reply;
    },
    json(body: unknown) {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
      return reply;
    },
  };
  return reply as unknown as Response;
}

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
    if (req.method === 'GET' && path === '/api/invoices') {
      listInvoices(req as unknown as Request, jsonReply(res));
      return;
    }
    const pay = /^\/api\/invoices\/([^/]+)\/pay$/.exec(path);
    if (req.method === 'POST' && pay) {
      payInvoice({ params: { id: pay[1] } } as unknown as Request<{ id: string }>, jsonReply(res));
      return;
    }
    // Files from dist/ only; any other path is a 404.
    const file = normalize(join(dist, path === '/' ? 'index.html' : path));
    const type = TYPES[extname(file)];
    if (req.method !== 'GET' || !type || !file.startsWith(dist + sep))
      throw Object.assign(new Error(), { code: 'ENOENT' });
    const body = await readFile(file);
    res.setHeader('content-type', type);
    res.end(body);
  } catch (err) {
    const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
    res.statusCode = missing ? 404 : 500;
    res.end(missing ? 'Not found' : 'Server error');
  }
});

server.listen(Number(process.env.PORT ?? 0), '127.0.0.1', () => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  console.log(`invoices demo on http://127.0.0.1:${port}/`);
});
