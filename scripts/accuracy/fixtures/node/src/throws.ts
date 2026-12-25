// Accuracy fixtures: throws that leave a function, and calls that only look like one (D-179).
// Each scenario's arguments are fixed in ../server.ts. Line numbers are the test: don't reformat.
import * as rules from './rules.ts';

// @scenario promise-catch
// @fn loadItem 1
// @fn promiseCatch 1
// @fn (anonymous) 1
async function loadItem(id: string): Promise<number> { //! 1
  if (id === '') throw new Error('no such item'); //! 1
  return id.length; //! 0
} //! ?
export async function promiseCatch(id: string): Promise<number> { //! 1
  const n = await loadItem(id).catch(() => -1); //! 1
  const doubled = n * 2; //! 1
  return doubled; //! 1
} //! ?

// @scenario then-reject
// @fn fetchPrice 1
// @fn thenReject 1
// @fn (anonymous) 1
async function fetchPrice(sku: string): Promise<number> { //! 1
  if (sku === 'gone') throw new Error('gone'); //! 1
  return 10; //! 0
} //! ?
export async function thenReject(sku: string): Promise<string> { //! 1
  const price = await fetchPrice(sku).then( //! 1
    (p) => p, //! 0
    () => 0, //! 1
  ); //! ?
  const label = `price ${price}`; //! 1
  return label; //! 1
} //! ?

// @scenario name-collide
// @fn parse 1
// @fn readSize 1
// @fn nameCollide 1
// @fn (anonymous) 1
// @fn (anonymous) 1
function parse(text: string): string { //! 1
  if (text === '') throw new Error('empty'); //! 1
  return text; //! 0
} //! ?
function readSize(text: string): number { //! 1
  const obj = JSON.parse(text); //! 1
  const keys = Object.keys(obj); //! 1
  return keys.length; //! 1
} //! ?
export async function nameCollide(): Promise<string> { //! 1
  const p = await Promise.resolve() //! 1
    .then(() => parse('')) //! 1
    .catch(() => 'none'); //! 1
  const size = readSize('{"a":1,"b":2}'); //! 1
  return `${p} ${size}`; //! 1
} //! ?

// @scenario namespace-call
// @fn nsCall 1
export function nsCall(text: string): string { //! 1
  const short = rules.mustBeShort(text); //! 1
  const upper = short.toUpperCase(); //! u
  return upper; //! u
} //! ?
