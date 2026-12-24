import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The Official MCP Registry accepts server.json only when its name equals the published
// package's mcpName, and it lists the version server.json names. A release bump must move both.
const repo = join(import.meta.dirname, '..', '..', '..');
const read = (file: string) => JSON.parse(readFileSync(join(repo, file), 'utf8'));

describe('server.json', () => {
  const server = read('server.json');
  const cli = read('packages/cli/package.json');

  it('names the cli package, its mcpName and its version', () => {
    expect(server.name).toBe(cli.mcpName);
    expect(server.version).toBe(cli.version);
    expect(server.packages).toHaveLength(1);
    expect(server.packages[0]).toMatchObject({
      registryType: 'npm',
      identifier: cli.name,
      version: cli.version,
      transport: { type: 'stdio' },
      packageArguments: [{ type: 'positional', value: 'mcp' }],
    });
  });

  it('keeps the description within the registry limit of 100 characters', () => {
    expect(server.description.length).toBeLessThanOrEqual(100);
  });
});
