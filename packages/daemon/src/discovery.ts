import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DaemonDiscovery, DISCOVERY_FILE } from '@lightpath-dev/protocol';

/**
 * Writes `.lightpath/daemon.json` with user-only permissions, plus a .gitignore for the folder.
 * The file is written whole to a temporary name in the same folder, then renamed over the real
 * one (D-186): a plain write creates the file empty first, and a reader in that gap read `""`.
 */
export async function writeDiscovery(workspaceRoot: string, info: DaemonDiscovery): Promise<string> {
  const file = join(workspaceRoot, DISCOVERY_FILE);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(join(dirname(file), '.gitignore'), '*\n');
  const temp = `${file}.${process.pid}.tmp`;
  try {
    // mode applies on POSIX; on Windows the file inherits the user's ACL from the workspace.
    await writeFile(temp, `${JSON.stringify(info, null, 2)}\n`, { mode: 0o600 });
    await renameOver(temp, file);
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
  return file;
}

/**
 * `rename` that a concurrent reader can't fail. On Windows an open file can't be replaced, but it
 * can be deleted (Node opens files with delete sharing). So retry for 100 ms, then remove the old
 * file first: a reader sees the old file, none, or the whole new one, never half of one.
 * The retries don't use timers (D-187): Windows timers fire on a ~16 ms tick, and a reader that
 * also waits on that tick met retry after retry, for seconds.
 * shortcut: a program that holds the file open without delete sharing for 2 s still fails this.
 */
async function renameOver(from: string, to: string): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      await rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? '';
      const waited = Date.now() - start;
      if (waited >= 2000 || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) throw err;
      if (waited >= 100) await rm(to, { force: true }).catch(() => {});
      await new Promise((r) => setImmediate(r));
    }
  }
}

/** Reads and validates the discovery file, or returns undefined if it's missing or invalid. */
export async function readDiscovery(workspaceRoot: string): Promise<DaemonDiscovery | undefined> {
  try {
    const raw = await readFile(join(workspaceRoot, DISCOVERY_FILE), 'utf8');
    const parsed = DaemonDiscovery.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export async function removeDiscovery(workspaceRoot: string): Promise<void> {
  await rm(join(workspaceRoot, DISCOVERY_FILE), { force: true });
}

/**
 * The nearest folder at or above `dir` with a valid discovery file, and what it says. This is where
 * `lightpath mcp` looks too, so `lightpath doctor` in a subfolder reports the daemon MCP would use.
 */
export async function findDiscovery(
  dir: string,
): Promise<{ root: string; info: DaemonDiscovery } | undefined> {
  for (let root = resolve(dir); ; ) {
    const info = await readDiscovery(root);
    if (info) return { root, info };
    const parent = dirname(root);
    if (parent === root) return undefined;
    root = parent;
  }
}
