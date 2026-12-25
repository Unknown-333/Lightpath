'use server';
// Accuracy fixtures (Next.js): server actions, called by the buttons in ./Lab.tsx.
// Line numbers are the test: don't reformat.

// @scenario next-server-action
// @fn saveNote 1
export async function saveNote(text: string): Promise<string> { //! 1
  if (text.length > 100) { //! 1
    return 'too long'; //! 0
  } //! ?
  const stored = text.toUpperCase(); //! 1
  return `${stored} saved`; //! 1
} //! ?

// @scenario next-overlap
// @fn slowAction 1
// @fn (anonymous) 1
export async function slowAction(): Promise<string> { //! 1
  await new Promise<void>((done) => setTimeout(done, 300)); //! 1
  return 'action done'; //! 1
} //! ?
// @end

// Called by the Warm up button (./Lab.tsx) before the scenarios, so this module is loaded first.
export async function ping(): Promise<string> {
  return 'ready';
}
