// GET /api/vendor: calls ../../../vendor/legacy.cjs, loaded at run time so the bundler leaves it as is.
import { createRequire } from 'node:module';
import { join } from 'node:path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const load = createRequire(join(process.cwd(), 'package.json'));
  const { legacyTotal } = load(join(process.cwd(), 'vendor', 'legacy.cjs'));
  return Response.json({ total: legacyTotal([1, 2, 3]) });
}
