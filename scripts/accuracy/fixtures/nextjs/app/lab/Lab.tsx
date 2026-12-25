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
