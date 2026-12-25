// Accuracy fixture (Next.js): a Pages Router API route, GET /api/legacy?n=21.
// Line numbers are the test: don't reformat.
import type { NextApiRequest, NextApiResponse } from 'next';

// @scenario next-pages-api
// @fn handler 1
export default function handler(req: NextApiRequest, res: NextApiResponse) { //! 1
  if (req.method !== 'GET') { //! 1
    res.status(405).json({ error: 'GET only' }); //! 0
    return; //! 0
  } //! ?
  const n = Number(req.query.n ?? 0); //! 1 span:?? 0
  res.status(200).json({ double: n * 2 }); //! 1
} //! ?
