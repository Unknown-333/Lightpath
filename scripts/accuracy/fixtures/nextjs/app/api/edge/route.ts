// Accuracy fixture (Next.js): a route handler on the Edge runtime, GET /api/edge. It doesn't run in
// Node, so the node-agent can't see it: the answer must state the limit (README section 4, `edge`).
// Line numbers are the test: don't reformat.
export const runtime = 'edge';

// @scenario next-edge
// @fn GET 1
export async function GET() { //! 1
  const at = 'edge'; //! 1
  return Response.json({ at }); //! 1
} //! ?
