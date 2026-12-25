// Accuracy fixture: a function called through a namespace import (src/throws.ts, namespace-call).
// Line numbers are the test: don't reformat.

// @scenario namespace-call
// @fn mustBeShort 1
export function mustBeShort(text: string): string { //! 1
  if (text.length > 3) throw new RangeError('too long'); //! 1
  return text; //! 0
} //! ?
