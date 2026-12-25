// GET /suspense-page: a Suspense boundary around an async server component (./Slow.tsx).
import { Suspense } from 'react';
import { Slow } from './Slow';

export const dynamic = 'force-dynamic';

export default function SuspensePage() {
  return (
    <Suspense fallback={<p>loading</p>}>
      <Slow />
    </Suspense>
  );
}
