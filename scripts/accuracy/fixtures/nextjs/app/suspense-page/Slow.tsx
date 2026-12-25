// Accuracy fixture (Next.js): an async server component streamed in behind a Suspense boundary.
// Line numbers are the test: don't reformat.

// @scenario next-suspense
// @fn Slow 1
// @fn (anonymous) 1
export async function Slow() { //! 1
  await new Promise((done) => setTimeout(done, 100)); //! 1
  const when = 'later'; //! 1
  return <p>streamed {when}</p>; //! 1
} //! ?
