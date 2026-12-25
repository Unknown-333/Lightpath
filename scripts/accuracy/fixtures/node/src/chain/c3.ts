// Accuracy fixture: the third file of the throw chain (a1.ts). Line numbers are the test: don't reformat.
import { level4 } from './d4.ts';

// @scenario throw-chain
// @fn level3 1
export function level3(n: number): number { //! 1
  const v = level4(n); //! 1
  const after3 = v + 3; //! u
  return after3; //! u
} //! ?
