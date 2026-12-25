// Accuracy fixture (Next.js): a module that only GET /api/cold loads, and that no warm-up touches. The
// request compiles the route and evaluates this module for the first time, so the module's top level
// runs inside the request and is part of its trace: a stated behaviour, not noise. Its top-level range
// also covers the `export ` of a function that is never called, so that line counts 1 too.
// Line numbers are the test: don't reformat.
const prefix = 'cold';

// @scenario next-cold-module
// @fn coldLabel 1
const suffix = ['x', 'y'].join('-'); //! 1
export function coldLabel(): string { //! 1
  return `${prefix} ${suffix}`; //! 1
} //! ?
export function neverCalled(): number { //! 1
  return 0; //! 0
} //! ?
