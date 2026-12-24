import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

export const CONFIG_FILE = 'lightpath.config.json';

const origin = z.string().refine(
  (s) => {
    try {
      const u = new URL(s);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'must be an http(s) origin, like http://localhost:3001' },
);

/**
 * `lightpath.config.json` (docs/ARCHITECTURE.md section 9.2). Every key is optional and a flag on
 * the command line wins over it. Unknown keys are errors, so a typo doesn't pass silently.
 */
export const LightpathConfig = z.strictObject({
  $schema: z.string().optional(),
  command: z
    .union([z.string().min(1), z.array(z.string().min(1)).min(1)])
    .optional()
    .describe('Dev command to run when none is given after --. A string runs in a shell.'),
  url: origin.optional().describe('App URL; detected from the command output when omitted'),
  webRoot: z.string().min(1).optional().describe('Folder the dev server serves from, relative to this file'),
  backend: z.array(origin).optional().describe('Remote backend origins to tag with the trace header'),
  roots: z.array(z.string().min(1)).min(1).optional().describe('Workspace roots, relative to this file'),
  ignore: z
    .array(z.string())
    .optional()
    .describe('Globs for workspace files to leave out of traces, like "src/generated/**"'),
  settleMs: z.number().int().min(50).max(10_000).optional().describe('Quiet time that ends a click (ms)'),
  maxSettleMs: z.number().int().min(500).max(60_000).optional().describe('Longest a click can last (ms)'),
  follow: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe(
      'run_action default: after a click settles, also trace fetch and XHR requests whose path contains this text, until timeoutMs after the press (D-164)',
    ),
  browser: z.boolean().optional().describe('false: trace backend requests only'),
  headless: z.boolean().optional().describe('Run the browser without a window'),
  cdpPort: z
    .number()
    .int()
    .min(1024)
    .max(65_535)
    .optional()
    .describe(
      "Open Chrome's debugging port on this port (local only), so Playwright MCP can drive the page and its clicks are traced. Any program on this computer can then drive the browser",
    ),
  profile: z
    .boolean()
    .optional()
    .describe(
      'true: keep the browser profile (cookies, sign-ins) between runs, in a cache folder outside the project. Use a test account. lightpath profile clear deletes it',
    ),
  autoStart: z
    .boolean()
    .optional()
    .describe(
      'true: lightpath mcp runs "command" with lightpath dev when a tool needs it and it isn\'t running',
    ),
});
export type LightpathConfig = z.infer<typeof LightpathConfig>;

export interface LoadedConfig {
  path: string;
  config: LightpathConfig;
}

export class ConfigError extends Error {}

/**
 * Reads `lightpath.config.json` from `dir` (or `file` when given). Returns undefined when there is
 * none; throws ConfigError with every problem when it doesn't parse or validate. Relative paths in
 * `webRoot` and `roots` become absolute against the file's folder.
 */
export async function loadConfig(dir: string, file?: string): Promise<LoadedConfig | undefined> {
  const path = resolve(dir, file ?? CONFIG_FILE);
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' && file === undefined) return undefined;
    throw new ConfigError(`can't read ${path}: ${(err as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new ConfigError(`${path} isn't valid JSON: ${(err as Error).message}${backslashHint(raw)}`);
  }
  const parsed = LightpathConfig.safeParse(json);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => {
      const where = i.path.length ? i.path.join('.') : '(top level)';
      return `  ${where}: ${i.message}`;
    });
    throw new ConfigError(`${path} has problems:\n${problems.join('\n')}`);
  }
  const base = dirname(path);
  const config = { ...parsed.data };
  // `\` or `/`, so a config written on Windows names the same folders on macOS and Linux (D-152).
  const local = (p: string) => resolve(base, p.replace(/\\/g, '/'));
  if (config.webRoot) config.webRoot = local(config.webRoot);
  if (config.roots) config.roots = config.roots.map(local);
  if (config.backend) config.backend = config.backend.map((b) => new URL(b).origin);
  if (config.url) config.url = new URL(config.url).href;
  return { path, config };
}

/**
 * For a file that isn't JSON: when a string has a backslash that isn't a JSON escape, like a
 * Windows path `"C:\Users\me"`, the same path with forward slashes (D-152). Empty otherwise.
 */
function backslashHint(raw: string): string {
  for (const m of raw.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
    const s = m[1] as string;
    if (/\\[^"\\/bfnrtu]/.test(s)) {
      return `. Backslashes in JSON strings must be doubled; write "${s}" as "${s.replace(/\\+/g, '/')}"`;
    }
  }
  return '';
}

/** JSON Schema for editors, from the same definition. A test keeps lightpath.config.schema.json equal to it. */
export function configJsonSchema(): unknown {
  return z.toJSONSchema(LightpathConfig, { target: 'draft-7' });
}
