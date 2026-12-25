// GET /api/cold: the only route that loads ../../../lib/cold.ts. lib/next.mjs never warms it.
import { coldLabel } from '../../../lib/cold';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ label: coldLabel() });
}
