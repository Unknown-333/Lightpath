// Accuracy fixture: the second file of the throw chain (a1.ts). Line numbers are the test: don't reformat.
import { level3 } from './c3.ts';

// @scenario throw-chain
// @fn level2 1
export function level2(n: number): number { //! 1
  const v = level3(n); //! 1
  const after2 = v + 2; //! u
  return after2; //! u
} //! ?
