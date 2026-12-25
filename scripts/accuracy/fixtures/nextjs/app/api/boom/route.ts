// Accuracy fixture (Next.js): GET /api/boom?n=5. deep() in ../../../lib/boom.ts throws and nothing
// catches it, so the handler answers 500. Line numbers are the test: don't reformat.
import { deep } from '../../../lib/boom';

export const dynamic = 'force-dynamic';

// @scenario next-throw
// @fn GET 1
export async function GET(req: Request) { //! 1
  const n = Number(new URL(req.url).searchParams.get('n')); //! 1
  const v = deep(n); //! 1
  return Response.json({ v }); //! 0
} //! ?