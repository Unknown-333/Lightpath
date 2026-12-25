// Accuracy fixtures (Next.js): plain server code called from a route handler. Every mark is hand-written;
// scripts/accuracy/README.md explains them. Arguments are fixed in ../app/api/s/[id]/route.ts.
// Line numbers are the test: don't reformat.

// @scenario next-else-if
// @fn grade 1
export function grade(kind: string): number { //! 1
  if (kind === 'a') { //! 1
    return 1; //! 0
  } else if (kind === 'b') { //! 1
    return 2; //! 1
  } else if (kind === 'c') { //! 0
    return 3; //! 0
  } //! ?
  return 0; //! 0
} //! ?

// @scenario next-early-return
// @fn totals 1
export function totals(cache: number[] | null, items: number[]): number[] { //! 1
  if (cache) return cache; //! 1
  const out: number[] = []; //! 0
  for (const n of items) out.push(n * 2); //! 0
  return out; //! 0
} //! ?

// @scenario next-loop
// @fn sumTo 1
// @fn (anonymous) 4
export function sumTo(n: number): number { //! 1
  let total = 0; //! 1
  for (let i = 1; i <= n; i++) { //! +
    total += i; //! 3
  } //! ?
  const words = ['a', 'b', 'c', 'd'].map((w) => w.toUpperCase()); //! 4
  return total + words.length; //! 1
} //! ?

// @scenario next-try-catch-finally
// @fn parseAge 1
export function parseAge(text: string): number { //! 1
  let age = -1; //! 1
  try { //! 1
    if (text === '') { //! 1
      throw new Error('empty'); //! 1
    } //! ?
    age = Number(text); //! 0
  } catch { //! 1
    age = 0; //! 1
  } finally { //! 1
    age += 1; //! 1
  } //! ?
  return age; //! 1
} //! ?
