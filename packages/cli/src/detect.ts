import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

// biome-ignore lint/suspicious/noControlCharactersInRegex: matching ANSI escape sequences is the point.
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const LOCAL_URL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d{2,5}(?:\/[^\s'")\]]*)?/;

/**
 * Finds the first local dev-server URL in a chunk of output, e.g. Vite's
 * `➜  Local:   http://localhost:5173/`. Returns it without a trailing slash.
 */
export function findLocalUrl(output: string): string | undefined {
  const match = LOCAL_URL.exec(output.replace(ANSI, ''));
  return match?.[0].replace(/\/$/, '');
}

/** Line-buffers a stream of chunks and reports the first local URL seen. */
export class UrlWatcher {
  #buffer = '';
  #found: string | undefined;

  get found(): string | undefined {
    return this.#found;
  }

  push(chunk: string): string | undefined {
    if (this.#found) return undefined;
    this.#buffer += chunk;
    const lines = this.#buffer.split(/\r?\n/);
    this.#buffer = lines.pop() ?? '';
    for (const line of lines) {
      const url = findLocalUrl(line);
      if (url) {
        this.#found = url;
        return url;
      }
    }
    // Keep memory bounded if the child prints a huge line without a newline.
    if (this.#buffer.length > 10_000) this.#buffer = this.#buffer.slice(-1000);
    return undefined;
  }
}

// Next.js (D-178). Facts below were read in next 16.5.3's own files, or in the published
// dist/bin/next of the versions named.

/** The config files next 16.5.3 reads (CONFIG_FILES in next/dist/shared/lib/constants.js). */
export const NEXT_CONFIG_FILES = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.mts'];
/** The Next.js versions Lightpath's Next.js tests run on. */
export const NEXT_TESTED = { major: 16, minor: 5, label: '16.5.x', pin: '16.5.3' };

/** `next dev` in a script: plain, through npx, or after an env setter such as cross-env. */
const NEXT_DEV = /(?:^|[\s;&|(])next\s+dev(?=$|[\s;&|)])/;

export interface PackageJson {
  scripts?: Record<string, unknown>;
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, unknown>;
}

export interface NextApp {
  /** The `next` range in package.json. */
  declared: string;
  /** The installed version, as Node resolves `next` from the app folder; undefined if not installed. */
  installed: string | undefined;
  /** The next.config file, if any. */
  configFile: string | undefined;
  /** The script that runs `next dev`: "dev" when it does, else the first one that does. */
  devScript: string | undefined;
  /** Router folders that exist: app, src/app, pages, src/pages. */
  routers: string[];
}

/**
 * A Next.js app: `next` in dependencies or devDependencies, plus a next.config file or a script
 * that runs `next dev`. Undefined for any other folder.
 */
export function detectNext(dir: string, pkg: PackageJson): NextApp | undefined {
  const declared = pkg.dependencies?.next ?? pkg.devDependencies?.next;
  if (typeof declared !== 'string') return undefined;
  const configFile = NEXT_CONFIG_FILES.find((f) => existsSync(join(dir, f)));
  const scripts = Object.entries(pkg.scripts ?? {}).filter(
    (e): e is [string, string] => typeof e[1] === 'string' && NEXT_DEV.test(e[1]),
  );
  const devScript = (scripts.find(([name]) => name === 'dev') ?? scripts[0])?.[0];
  if (!configFile && !devScript) return undefined;
  return {
    declared,
    installed: installedNext(dir),
    configFile,
    devScript,
    routers: ['app', 'src/app', 'pages', 'src/pages'].filter((d) => isDir(join(dir, d))),
  };
}

/**
 * The `next` the app's own folders hold: `node_modules/next` from `dir` up. Node's resolver also
 * reads NODE_PATH, which pnpm's bin shims set to the workspace's hoisted packages, so a Next.js
 * installed anywhere in a monorepo would count as this app's (found in CI after examples/nextjs).
 */
function installedNext(dir: string): string | undefined {
  for (let d = dir; ; d = dirname(d)) {
    try {
      const raw = readFileSync(join(d, 'node_modules', 'next', 'package.json'), 'utf8');
      const { version } = JSON.parse(raw) as { version?: unknown };
      return typeof version === 'string' ? version : undefined;
    } catch {
      // Not in this folder; try the parent.
    }
    if (dirname(d) === d) return undefined;
  }
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * `basePath: '/docs'` in the app's next.config file. Next serves every page under it, but `next dev`
 * prints the bare origin, so the URL Lightpath finds in the output opens a 404 page.
 * shortcut: a text match, so a basePath built at runtime isn't seen; load the config the way next
 * does if a report needs that.
 */
export function nextBasePath(dir: string, next: NextApp): string | undefined {
  if (!next.configFile) return undefined;
  let text = '';
  try {
    text = readFileSync(join(dir, next.configFile), 'utf8');
  } catch {
    return undefined;
  }
  const m = /\bbasePath\s*:\s*(['"`])(\/[^'"`]*)\1/.exec(text);
  return m?.[2] && m[2] !== '/' ? m[2].replace(/\/+$/, '') : undefined;
}

/** The page `next dev` serves with these args: `-H`/`--hostname` (default localhost), `-p`/`--port` (default 3000), then basePath. */
export function nextAppUrl(args: readonly string[], basePath: string): string {
  const value = (short: string, long: string) => {
    const i = args.findIndex((a) => a === short || a === long);
    if (i >= 0) return args[i + 1];
    return args.find((a) => a.startsWith(`${long}=`))?.slice(long.length + 1);
  };
  const host = value('-H', '--hostname') ?? 'localhost';
  const port = value('-p', '--port') ?? '3000';
  return `http://${host}:${port}${basePath}`;
}

/** The app's page URL under `basePath`, from the host and port its dev script gives next dev. */
export function nextUrl(next: NextApp, pkg: PackageJson, basePath: string): string {
  const line = next.devScript ? pkg.scripts?.[next.devScript] : undefined;
  return nextAppUrl((typeof line === 'string' ? nextDevArgs(line) : undefined) ?? [], basePath);
}

/** [major, minor, patch] of a version like 16.5.3 or 15.0.0-canary.1; undefined if it isn't one. */
export function parseVersion(version: string): [number, number, number] | undefined {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

/** The part of a script line after `next dev`, up to the next `&&`, `;` or `|`. */
export function nextDevArgs(line: string): string[] | undefined {
  const m = NEXT_DEV.exec(line);
  if (!m) return undefined;
  const rest = line.slice(m.index + m[0].length).split(/&&|\|\||[;|]/)[0] ?? '';
  return rest.trim().split(/\s+/).filter(Boolean);
}

/**
 * The bundler `next dev` runs with these args. From next 16.0.0 Turbopack is the default and
 * `--webpack` picks webpack; before 16 webpack is the default and `--turbo` (all versions) or
 * `--turbopack` (15.0.1 and newer) picks Turbopack.
 */
export function nextBundler(major: number, args: readonly string[]): 'turbopack' | 'webpack' {
  const turbo = args.includes('--turbo') || args.includes('--turbopack');
  const webpack = args.includes('--webpack') || args.includes('--custom-webpack');
  if (major >= 16) return webpack && !turbo ? 'webpack' : 'turbopack';
  return turbo ? 'turbopack' : 'webpack';
}
