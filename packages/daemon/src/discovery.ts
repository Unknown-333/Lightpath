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
 * `rename`, tried again for up to 2 s on Windows, where replacing a file that a reader has open
 * fails with EPERM, EACCES or EBUSY until the reader closes it.
 */
async function renameOver(from: string, to: string): Promise<void> {
  const deadline = Date.now() + 2000;
  for (;;) {
    try {
      await rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? '';
      if (Date.now() >= deadline || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) throw err;
      await new Promise((r) => setTimeout(r, 10));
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
