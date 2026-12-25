// Accuracy fixture: the last file of the throw chain (a1.ts), the one that throws.
// Line numbers are the test: don't reformat.

// @scenario throw-chain
// @fn level4 1
export function level4(n: number): number { //! 1
  if (n > 1) throw new Error('deep'); //! 1
  return n; //! 0
} //! ?
