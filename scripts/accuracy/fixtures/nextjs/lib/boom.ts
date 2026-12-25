// Accuracy fixture (Next.js): a lib function that throws for n > 1, called by app/api/boom/route.ts
// with no try around the call. Line numbers are the test: don't reformat.

// @scenario next-throw
// @fn deep 1
export function deep(n: number): number { //! 1
  if (n > 1) { //! 1
    throw new Error('too big'); //! 1
  } //! ?
  return n; //! 0
} //! ?