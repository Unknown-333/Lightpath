// Accuracy fixture (Next.js): a server component, rendered by GET /server-page.
// Line numbers are the test: don't reformat.
export const dynamic = 'force-dynamic';

// @scenario next-server-component
// @fn ServerPage 1
// @fn (anonymous) 3
export default function ServerPage() { //! 1
  const rows = ['a', 'b', 'c']; //! 1
  if (rows.length === 0) { //! 1
    return <p>nothing</p>; //! 0
  } //! ?
  const items = rows.map((r) => <li key={r}>{r}</li>); //! 3
  return <ul>{items}</ul>; //! 1
} //! ?
