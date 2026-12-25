import type { DropReason } from '@lightpath-dev/protocol';
import { compileIgnore } from './ignore.js';

export interface ResolveContext {
  /** Absolute workspace roots, any slash style. */
  workspaceRoots: readonly string[];
  /** Dev servers whose URL paths map onto a directory, e.g. Vite at http://localhost:5173 → C:/repo/web. */
  devServers?: readonly { origin: string; root: string }[];
  /** Globs from `lightpath.config.json`, matched against workspace-relative paths (see ignore.ts). */
  ignore?: readonly string[];
  /**
   * Whether a resolved absolute path is a file on disk. When set, a path that is not one is
   * dropped as `no-source-map` instead of shown (D-177). Unset in pure tests.
   */
  exists?: (absolute: string) => boolean;
}

export type Resolved =
  | { kind: 'workspace'; path: string; absolute: string }
  | {
      kind: 'dropped';
      reason: DropReason;
      /** Workspace-relative path, for a drop inside the roots that is not the user's file (D-177). */
      path?: string;
      /** Next.js build output (`.next/`, `/_next/`). */
      generated?: true;
    };

const INTERNAL_MARKERS = [
  '/@vite/',
  '/@react-refresh',
  '/@id/__x00__',
  '/__vite',
  '/lightpath-agent/',
  '/@lightpath-dev/',
];

/**
 * Resolves a script URL (or a resolved source map `sources` entry) to a workspace-relative path.
 * Pure string logic so it runs in the daemon, the extension, and tests alike.
 */
export function resolveFile(url: string, ctx: ResolveContext): Resolved {
  if (
    url === '' ||
    url.startsWith('node:') ||
    url.startsWith('data:') ||
    url.startsWith('evalmachine') ||
    // React's stand-ins for server stack frames in the browser (`about://React/Server/...`, D-177).
    url.startsWith('about:')
  ) {
    return { kind: 'dropped', reason: 'internal' };
  }
  if (INTERNAL_MARKERS.some((m) => url.includes(m))) {
    return { kind: 'dropped', reason: 'internal' };
  }
  const base = ctx.devServers?.[0]?.root ?? ctx.workspaceRoots[0];
  const project = turbopackProjectPath(url);
  const webpack = project ?? webpackModulePath(url);
  if (webpack !== undefined) {
    if (webpack === 'internal') return { kind: 'dropped', reason: 'internal' };
    if (webpack === 'node_modules') return { kind: 'dropped', reason: 'node_modules' };
    if (base === undefined) return { kind: 'dropped', reason: 'outside-workspace' };
    return inWorkspace(joinPath(normalizePath(base), webpack), ctx);
  }
  if (/[/\\]node_modules[/\\]/.test(url)) return { kind: 'dropped', reason: 'node_modules' };

  const absolute = toAbsolutePath(url, ctx);
  if (absolute === undefined) return { kind: 'dropped', reason: 'outside-workspace' };
  // Next.js serves its build output under `<basePath>/_next/`: generated code, never a user file.
  const generated = /^https?:\/\//.test(url) && /\/_next\//.test(new URL(url).pathname);
  return inWorkspace(absolute, ctx, generated);
}

/**
 * The workspace path, or a drop, for a resolved absolute path. Next.js build output (`.next/`,
 * `/_next/` URLs) and, when the context can check the disk, files that don't exist are dropped as
 * `no-source-map`, with their path: lines are never shown under a path that is not the user's own
 * file (D-177).
 */
function inWorkspace(absolute: string, ctx: ResolveContext, generated = false): Resolved {
  for (const root of ctx.workspaceRoots) {
    const rel = relativeTo(normalizePath(root), absolute);
    if (rel === undefined) continue;
    // `.next-internal/` is Turbopack's virtual folder for Next's loaders (the server actions loader).
    if (generated || /(^|\/)\.next(-internal)?\//.test(rel)) {
      // Turbopack names some modules with a label after the path, `actions.mjs (server actions
      // loader)`: the label isn't part of the file's path.
      const path = rel.replace(/ \([^()/]*\)$/, '');
      return { kind: 'dropped', reason: 'no-source-map', path, generated: true };
    }
    if (ctx.ignore?.length && ignoreMatcher(ctx.ignore)(rel)) return { kind: 'dropped', reason: 'ignored' };
    if (ctx.exists && !ctx.exists(absolute)) return { kind: 'dropped', reason: 'no-source-map', path: rel };
    return { kind: 'workspace', path: rel, absolute };
  }
  // A `/_next/` URL of an origin with no known root: still generated, never a user file.
  return { kind: 'dropped', reason: generated ? 'no-source-map' : 'outside-workspace' };
}

const matchers = new WeakMap<readonly string[], (path: string) => boolean>();

/** Compiles a context's ignore list once; contexts are reused for every script. */
function ignoreMatcher(patterns: readonly string[]): (path: string) => boolean {
  let m = matchers.get(patterns);
  if (!m) {
    m = compileIgnore(patterns);
    matchers.set(patterns, m);
  }
  return m;
}

/**
 * Module path inside a webpack URL, relative to webpack's `context` (D-087):
 * `webpack://<name>/./src/a.tsx?33d7` (source map sources, and module URLs with the `eval` devtool)
 * and `webpack-internal:///./src/a.tsx` (module URLs with the `eval-*-source-map` devtools).
 * Loader chains (`css-loader!./src/a.css`) keep the last request. Webpack's own runtime is internal.
 * Next.js puts a layer before the request (`webpack-internal:///(app-pages-browser)/./app/page.tsx`);
 * the layer is removed, but a route group folder like `app/(shop)/` is kept (D-177). Next's own
 * prebuilt bundles (`webpack://next/...`, `webpack-internal://nextjs/...`) are internal.
 * Returns undefined for any other URL.
 */
export function webpackModulePath(url: string): string | 'internal' | 'node_modules' | undefined {
  const match = /^webpack(?:-internal)?:\/\/([^/]*)\/(.*)$/.exec(url);
  if (!match) return undefined;
  if (match[1] === 'next' || match[1] === 'nextjs') return 'internal';
  const request = (match[2] ?? '').split('!').pop()?.split(/[?#]/)[0]?.replace(NEXT_LAYER, '') ?? '';
  if (/(^|[/\\])node_modules[/\\]/.test(request)) return 'node_modules';
  if (request === '' || /^(webpack\/|\(webpack\)|external )/.test(request)) return 'internal';
  return request;
}

/**
 * Next.js 16.5.3's webpack layers (WEBPACK_LAYERS_NAMES in next/dist/lib/constants.js). Only these
 * are removed, so a route group such as `(shop)` stays part of the path.
 */
const NEXT_LAYER =
  /^\((?:shared|rsc|ssr|action-browser|api-node|api-edge|middleware|instrument|edge-asset|app-pages-browser|pages-dir-browser|pages-dir-edge|pages-dir-node)\)\//;

/**
 * Module path inside a Turbopack URL: `turbopack:///[project]/app/page.tsx` is relative to the
 * project root. Turbopack's own runtime (`[turbopack]`) and any other `turbopack://` source are
 * internal. Returns undefined for any other URL.
 */
export function turbopackProjectPath(url: string): string | 'internal' | 'node_modules' | undefined {
  if (!url.startsWith('turbopack://')) return undefined;
  const match = /^turbopack:\/\/\/?\[project\]\/(.*)$/.exec(url);
  if (!match) return 'internal';
  const path = decodeURIComponent(match[1]?.split(/[?#]/)[0] ?? '');
  if (/(^|[/\\])node_modules[/\\]/.test(path)) return 'node_modules';
  return path === '' ? 'internal' : path;
}

/** Joins a relative or absolute module path onto an absolute base, resolving `.` and `..`. */
function joinPath(base: string, path: string): string {
  if (/^[a-zA-Z]:[/\\]/.test(path) || path.startsWith('/')) return normalizePath(path);
  const parts = base.split('/');
  for (const segment of path.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length > 1) parts.pop();
    } else parts.push(segment);
  }
  return normalizePath(parts.join('/'));
}

/** Forward slashes, no trailing slash, uppercase drive letter. */
export function normalizePath(p: string): string {
  let out = p.replace(/\\/g, '/');
  if (/^[a-zA-Z]:/.test(out)) out = out[0]?.toUpperCase() + out.slice(1);
  if (out.length > 1 && out.endsWith('/') && !/^[A-Z]:\/$/.test(out)) out = out.slice(0, -1);
  return out;
}

function toAbsolutePath(url: string, ctx: ResolveContext): string | undefined {
  if (url.startsWith('file://')) {
    // file:///C:/repo/a.ts → C:/repo/a.ts ; file:///home/me/a.ts → /home/me/a.ts
    let p = decodeURIComponent(url.slice('file://'.length).split(/[?#]/)[0] ?? '');
    if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1);
    return normalizePath(p);
  }
  if (/^https?:\/\//.test(url)) {
    const parsed = new URL(url);
    const pathname = decodeURIComponent(parsed.pathname);
    // Vite serves files outside its root as /@fs/<absolute path>.
    if (pathname.startsWith('/@fs/'))
      return normalizePath(pathname.slice('/@fs'.length).replace(/^\/([a-zA-Z]:)/, '$1'));
    const server = ctx.devServers?.find((s) => s.origin === parsed.origin);
    if (!server) return undefined;
    return normalizePath(`${normalizePath(server.root)}${pathname}`);
  }
  if (/^[a-zA-Z]:[/\\]/.test(url) || url.startsWith('/')) return normalizePath(url);
  return undefined;
}

function relativeTo(root: string, absolute: string): string | undefined {
  // Windows paths compare case-insensitively.
  const windows = /^[A-Z]:/.test(root);
  const a = windows ? absolute.toLowerCase() : absolute;
  const r = windows ? root.toLowerCase() : root;
  if (a === r) return undefined;
  const prefix = r.endsWith('/') ? r : `${r}/`;
  return a.startsWith(prefix) ? absolute.slice(prefix.length) : undefined;
}
