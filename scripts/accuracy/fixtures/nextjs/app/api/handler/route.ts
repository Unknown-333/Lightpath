// Accuracy fixture (Next.js): an App Router route handler, GET /api/handler?kind=json.
// Line numbers are the test: don't reformat.
export const dynamic = 'force-dynamic';

// @scenario next-route-handler
// @fn GET 1
export async function GET(req: Request) { //! 1
  const kind = new URL(req.url).searchParams.get('kind'); //! 1
  if (kind === 'csv') { //! 1
    return new Response('a,b'); //! 0
  } //! ?
  return Response.json({ kind }); //! 1
} //! ?
export async function POST() { //! 0
  return Response.json({ ok: true }); //! 0
} //! ?
