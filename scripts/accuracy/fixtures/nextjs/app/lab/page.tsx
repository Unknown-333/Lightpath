// GET /lab: the page the browser scenarios click on (./Lab.tsx).
import { Counter, Loader, Overlap, SaveNote, WarmUp } from './Lab';

export default function LabPage() {
  return (
    <main>
      <Counter />
      <SaveNote />
      <Overlap />
      <Loader />
      <WarmUp />
    </main>
  );
}
