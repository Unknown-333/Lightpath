// Accuracy fixture (Next.js): a route handler on the Edge runtime, GET /api/edge. In next dev 16.5.3 it
// runs inside the Node process Lightpath traces, so its marks are checked like any other (D-179).
// Line numbers are the test: don't reformat.
export const runtime = 'edge';

// @scenario next-edge
// @fn GET 1
export async function GET() { //! 1
  const at = 'edge'; //! 1
  return Response.json({ at }); //! 1
} //! ?
