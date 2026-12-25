// Accuracy fixture (Next.js): GET /api/slow, fetched by the "Warm and save" click at the same time as a
// server action, so the two requests overlap. Line numbers are the test: don't reformat.
export const dynamic = 'force-dynamic';

// @scenario next-overlap
// @fn GET 1
// @fn GET.Response.json.warmed 1
export async function GET() { //! 1
  await new Promise<void>((done) => setTimeout(done, 300)); //! 1
  return Response.json({ warmed: true }); //! 1
} //! ?
