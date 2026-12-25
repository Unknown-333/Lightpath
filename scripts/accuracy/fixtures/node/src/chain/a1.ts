// Accuracy fixture: a throw that passes through 4 files, a1 -> b2 -> c3 -> d4 (D-179). d4 throws and
// nothing on the way catches it. Line numbers are the test: don't reformat.
import { level2 } from './b2.ts';

// @scenario throw-chain
// @fn level1 1
export function level1(n: number): number { //! 1
  const v = level2(n); //! 1
  const after1 = v + 1; //! u
  return after1; //! u
} //! ?
