// Accuracy fixture (Next.js): middleware, which runs on the Edge runtime. It answers GET /api/mw/*
// itself. The answer must state the limit (README section 4, `edge`). Line numbers are the test.
import { NextResponse } from 'next/server';

export const config = { matcher: '/api/mw/:path*' };

// @scenario next-middleware
// @fn middleware 1
export function middleware(req: Request) { //! 1
  const path = new URL(req.url).pathname; //! 1
  return NextResponse.json({ from: 'middleware', path }); //! 1
} //! ?
