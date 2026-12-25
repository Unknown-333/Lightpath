// GET /lab: the page the browser scenarios click on (./Lab.tsx).
import { Counter, Overlap, SaveNote, WarmUp } from './Lab';

export default function LabPage() {
  return (
    <main>
      <Counter />
      <SaveNote />
      <Overlap />
      <WarmUp />
    </main>
  );
}
