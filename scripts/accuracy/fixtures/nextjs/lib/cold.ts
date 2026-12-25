// Accuracy fixture (Next.js): a module that only GET /api/cold loads, and that no warm-up touches. The
// request compiles the route and evaluates this module for the first time, so the module's top level
// runs inside the request and is part of its trace: a stated behaviour, not noise. Both bundlers turn
// `export function` into a plain function plus a getter, so a function never called stays 0 (CI).
// Line numbers are the test: don't reformat.
const prefix = 'cold';

// @scenario next-cold-module
// @fn coldLabel 1
const suffix = ['x', 'y'].join('-'); //! 1
export function coldLabel(): string { //! 1
  return `${prefix} ${suffix}`; //! 1
} //! ?
export function neverCalled(): number { //! 0
  return 0; //! 0
} //! ?
