import { describe, expect, it } from 'vitest';
import { normalizePath, type ResolveContext, resolveFile } from '../src/resolve.js';

const win: ResolveContext = {
  workspaceRoots: ['C:\\Users\\me\\shop\\'],
  devServers: [{ origin: 'http://localhost:5173', root: 'C:\\Users\\me\\shop\\web' }],
};
const posix: ResolveContext = { workspaceRoots: ['/home/me/shop'] };

describe('resolveFile', () => {
  it.each([
    ['file:///C:/Users/me/shop/server/routes/orders.ts', 'server/routes/orders.ts'],
    ['file:///c:/Users/ME/shop/server/a.ts', 'server/a.ts'], // Windows paths compare case-insensitively
    ['file:///C:/Users/me/shop/my%20dir/a.ts', 'my dir/a.ts'],
    ['http://localhost:5173/src/Cart.tsx?t=1730000000', 'web/src/Cart.tsx'],
    ['http://localhost:5173/@fs/C:/Users/me/shop/shared/money.ts', 'shared/money.ts'],
    ['C:\\Users\\me\\shop\\server\\index.ts', 'server/index.ts'],
  ])('%s → %s', (url, path) => {
    expect(resolveFile(url, win)).toMatchObject({ kind: 'workspace', path });
  });

  it.each([
    ['file:///C:/Users/me/shop/node_modules/express/index.js', 'node_modules'],
    ['http://localhost:5173/node_modules/.vite/deps/react.js', 'node_modules'],
    ['node:internal/modules/run_main', 'internal'],
    ['http://localhost:5173/@vite/client', 'internal'],
    ['http://localhost:5173/@react-refresh', 'internal'],
    ['', 'internal'],
    ['file:///C:/Users/me/other/a.ts', 'outside-workspace'],
    ['https://cdn.example.com/lib.js', 'outside-workspace'],
  ])('%s is dropped as %s', (url, reason) => {
    expect(resolveFile(url, win)).toEqual({ kind: 'dropped', reason });
  });

  // Webpack module paths are relative to webpack's context, the dev server's root (D-087).
  it.each([
    ['webpack://tududi/./frontend/components/Login.tsx?33d7', 'web/frontend/components/Login.tsx'],
    ['webpack-internal:///./frontend/App.tsx', 'web/frontend/App.tsx'],
    ['webpack:///./src/a.js', 'web/src/a.js'],
    ['webpack://app/../shared/money.ts', 'shared/money.ts'],
    [
      'webpack-internal:///./node_modules/css-loader/dist/cjs.js!./frontend/styles/app.css',
      'web/frontend/styles/app.css',
    ],
  ])('%s → %s', (url, path) => {
    expect(resolveFile(url, win)).toMatchObject({ kind: 'workspace', path });
  });

  it.each([
    ['webpack://tududi/webpack/runtime/jsonp chunk loading', 'internal'],
    ['webpack://tududi/(webpack)/hot/dev-server.js', 'internal'],
    ['webpack-internal:///./node_modules/react/index.js', 'node_modules'],
    ['webpack://tududi/external "react"', 'internal'],
    ['webpack://app/../../elsewhere/a.ts', 'outside-workspace'],
  ])('%s is dropped as %s', (url, reason) => {
    expect(resolveFile(url, win)).toEqual({ kind: 'dropped', reason });
  });

  it('resolves webpack paths against the first workspace root without a dev server', () => {
    expect(resolveFile('webpack://app/./src/a.ts', posix)).toMatchObject({ path: 'src/a.ts' });
  });

  it('resolves POSIX file URLs case-sensitively', () => {
    expect(resolveFile('file:///home/me/shop/a.ts', posix)).toMatchObject({ path: 'a.ts' });
    expect(resolveFile('file:///home/me/Shop/a.ts', posix)).toEqual({
      kind: 'dropped',
      reason: 'outside-workspace',
    });
  });

  it('does not treat a sibling directory with the same prefix as inside the root', () => {
    expect(resolveFile('file:///home/me/shop-old/a.ts', posix)).toEqual({
      kind: 'dropped',
      reason: 'outside-workspace',
    });
  });
});

// Next.js 16.5.3 (D-177). URLs and sources as measured in a scratch app (docs/design/nextjs-browser-notes.md).
describe('resolveFile with Next.js', () => {
  const next: ResolveContext = {
    workspaceRoots: ['C:\\Users\\me\\site'],
    devServers: [{ origin: 'http://localhost:3000', root: 'C:\\Users\\me\\site' }],
  };
  const layers = [
    'shared',
    'rsc',
    'ssr',
    'action-browser',
    'api-node',
    'api-edge',
    'middleware',
    'instrument',
    'edge-asset',
    'app-pages-browser',
    'pages-dir-browser',
    'pages-dir-edge',
    'pages-dir-node',
  ];
  it.each(layers)('removes the (%s) layer from webpack module URLs', (layer) => {
    expect(resolveFile(`webpack-internal:///(${layer})/./app/page.tsx`, next)).toMatchObject({
      kind: 'workspace',
      path: 'app/page.tsx',
    });
  });

  it.each([
    // A route group is a real folder, kept; only a known layer before it is removed.
    ['webpack-internal:///(app-pages-browser)/./app/(shop)/cart/page.tsx', 'app/(shop)/cart/page.tsx'],
    ['webpack-internal:///./app/(shop)/cart/page.tsx', 'app/(shop)/cart/page.tsx'],
    ['webpack-internal:///(app-pages-browser)/./src/app/page.tsx', 'src/app/page.tsx'],
    ['webpack-internal:///(pages-dir-browser)/./pages/legacy.tsx', 'pages/legacy.tsx'],
    ['turbopack:///[project]/app/page.tsx', 'app/page.tsx'],
    ['turbopack:///[project]/app/(shop)/cart/page.tsx', 'app/(shop)/cart/page.tsx'],
    ['file:///C:/Users/me/site/app/components/Counter.tsx', 'app/components/Counter.tsx'],
    ['C:\\Users\\me\\site\\pages\\legacy.tsx', 'pages/legacy.tsx'],
  ])('%s → %s', (url, path) => {
    expect(resolveFile(url, next)).toMatchObject({ kind: 'workspace', path });
  });

  it.each([
    ['turbopack:///[turbopack]/browser/runtime/base/runtime-base.ts', 'internal'],
    ['turbopack:///[next]/entry/app.tsx', 'internal'],
    ['turbopack:///[project]/node_modules/react/index.js', 'node_modules'],
    ['webpack://next/./src/next-devtools/dev-overlay/components/toast/style.css', 'internal'],
    ['webpack-internal://nextjs/webpack.js', 'internal'],
    ['webpack-internal:///(app-pages-browser)/./node_modules/next/dist/client/app-index.js', 'node_modules'],
    ['about://React/Server/webpack-internal:///(rsc)/./app/page.tsx?2', 'internal'],
    [
      'about://React/Server/C:%5CUsers%5Cme%5Csite%5C.next%5Cdev%5Cserver%5Cchunks%5Cssr%5Ca._.js?0',
      'internal',
    ],
    ['http://localhost:3000/_next/static/chunks/x.js', 'no-source-map'],
    // A /_next/ chunk of an origin with no known root is outside the roots, like any other URL.
    ['http://localhost:4000/_next/static/chunks/x.js', 'outside-workspace'],
  ])('%s is dropped as %s', (url, reason) => {
    expect(resolveFile(url, next)).toMatchObject({ kind: 'dropped', reason });
  });

  it.each([
    [
      'http://localhost:3000/_next/static/chunks/_1atjfh4i154zl._.js',
      '_next/static/chunks/_1atjfh4i154zl._.js',
    ],
    ['http://localhost:3000/docs/_next/static/chunks/app/page.js', 'docs/_next/static/chunks/app/page.js'], // basePath
    ['file:///C:/Users/me/site/.next/dev/server/chunks/ssr/a._.js', '.next/dev/server/chunks/ssr/a._.js'],
    ['C:\\Users\\me\\site\\.next\\server\\app\\page.js', '.next/server/app/page.js'],
    // Turbopack's label after the path is not part of it.
    [
      'file:///C:/Users/me/site/.next-internal/server/app/lab/page/actions.mjs (server actions loader)',
      '.next-internal/server/app/lab/page/actions.mjs',
    ],
  ])('%s is generated output, dropped with its path', (url, path) => {
    expect(resolveFile(url, next)).toEqual({
      kind: 'dropped',
      reason: 'no-source-map',
      path,
      generated: true,
    });
  });

  it('drops a path that is not a file on disk when the context can check', () => {
    const exists = (p: string) => p === 'C:/Users/me/site/app/page.tsx';
    expect(resolveFile('file:///C:/Users/me/site/app/page.tsx', { ...next, exists })).toMatchObject({
      kind: 'workspace',
    });
    expect(resolveFile('http://localhost:3000/cart', { ...next, exists })).toEqual({
      kind: 'dropped',
      reason: 'no-source-map',
      path: 'cart',
    });
  });
});

describe('normalizePath', () => {
  it.each([
    ['c:\\repo\\a\\', 'C:/repo/a'],
    ['C:/', 'C:/'],
    ['/home/me/', '/home/me'],
  ])('%s → %s', (input, out) => {
    expect(normalizePath(input)).toBe(out);
  });
});
