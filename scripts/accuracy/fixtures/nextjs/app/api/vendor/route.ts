// GET /api/vendor: calls ../../../vendor/legacy.cjs, loaded at run time so neither bundler touches it
// (process.getBuiltinModule is not followed by webpack or Turbopack).
import { join } from 'node:path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { createRequire } = process.getBuiltinModule('node:module');
  const load = createRequire(join(process.cwd(), 'package.json'));
  const { legacyTotal } = load(join(process.cwd(), 'vendor', 'legacy.cjs'));
  return Response.json({ total: legacyTotal([1, 2, 3]) });
}
