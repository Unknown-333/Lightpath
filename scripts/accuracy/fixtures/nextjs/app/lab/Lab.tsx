'use client';
// Accuracy fixtures (Next.js): a client component's render vs its handlers. Each scenario is one click
// after the page loaded and rendered once, so the first render is in no click's trace. No StrictMode
// (next.config.mjs). Line numbers are the test: don't reformat.
import { useState } from 'react';
import { ping, saveNote, slowAction } from './actions';

// @scenario next-client-handler
// @click Add one
// @fn Counter 1
// @fn increment 1
export function Counter() { //! 1
  const [n, setN] = useState(0); //! 1
  const increment = () => { //! 1
    setN(n + 1); //! 1
  }; //! ?
  const reset = () => { //! 1
    setN(0); //! 0
  }; //! ?
  const parity = n % 2 === 0 ? 'even' : 'odd'; //! 1 span:'even'
  return <p><button type="button" onClick={increment}>Add one ({n}, {parity})</button><button type="button" onClick={reset}>Reset</button></p>; //! 1
} //! ?

// @scenario next-server-action
// @click Save note
// @fn SaveNote 1
// @fn save 1
export function SaveNote() { //! 1
  const [saved, setSaved] = useState(''); //! 1
  async function save() { //! 1
    const result = await saveNote('hello'); //! 1
    setSaved(result); //! 1
  } //! ?
  return <p><button type="button" onClick={save}>Save note</button> {saved}</p>; //! 1
} //! ?

// @scenario next-overlap
// @click Warm and save
// @fn Overlap 1
// @fn both 1
export function Overlap() { //! 1
  const [msg, setMsg] = useState(''); //! 1
  async function both() { //! 1
    const [warm, done] = await Promise.all([fetch('/api/slow'), slowAction()]); //! 1
    setMsg(`${warm.status} ${done}`); //! 1
  } //! ?
  return <p><button type="button" onClick={both}>Warm and save</button> {msg}</p>; //! 1
} //! ?

// @scenario next-client-catch
// @click Load total
// @fn readItem 1
// @fn parse 1
// @fn Loader 1
// @fn load 1
// @fn (anonymous) 1
// @fn (anonymous) 1
// @fn (anonymous) 1
async function readItem(id: string): Promise<number> { //! 1
  if (id === '') throw new Error('no such item'); //! 1
  return id.length; //! 0
} //! ?
function parse(text: string): string { //! 1
  if (text === '') throw new Error('empty'); //! 1
  return text; //! 0
} //! ?
export function Loader() { //! 1
  const [total, setTotal] = useState(''); //! 1
  async function load() { //! 1
    const n = await readItem('').catch(() => -1); //! 1
    const p = await Promise.resolve() //! 1
      .then(() => parse('')) //! 1
      .catch(() => 'none'); //! 1
    const size = Object.keys(JSON.parse('{"a":1}')).length; //! 1
    setTotal(`${n} ${p} ${size}`); //! 1
  } //! ?
  return <p><button type="button" onClick={load}>Load total</button> {total}</p>; //! 1
} //! ?
// @end

// Clicked once before the scenarios (lib/next.mjs), so ./actions.ts is loaded before any measured
// click: the module's first evaluation runs its top level, which no scenario's marks hold.
export function WarmUp() {
  const [state, setState] = useState('');
  return (
    <p>
      <button type="button" onClick={async () => setState(await ping())}>
        Warm up
      </button>{' '}
      {state}
    </p>
  );
}
