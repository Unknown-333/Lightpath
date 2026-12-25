// GET /lab: the page the browser scenarios click on (./Lab.tsx).
import { Counter, Overlap, SaveNote } from './Lab';

export default function LabPage() {
  return (
    <main>
      <Counter />
      <SaveNote />
      <Overlap />
    </main>
  );
}
