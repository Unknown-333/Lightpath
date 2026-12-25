// Accuracy fixture (Next.js): GET /api/cold-await, which no warm-up loads, so the request compiles
// the route. The handler runs code, waits, then runs more. Line numbers are the test: don't reformat.
export const dynamic = 'force-dynamic';
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// @scenario next-cold-await
// @fn GET 1
export async function GET() { //! 1
  const label = ['cold', 'await'].join('-'); //! 1
  await pause(30); //! 1
  const after = label.toUpperCase(); //! 1
  return Response.json({ after }); //! 1
} //! ?