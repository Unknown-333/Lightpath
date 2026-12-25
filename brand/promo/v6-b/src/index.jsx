// Remotion entry: the wide (16:9) and tall (9:16) cuts, both 60 fps, from one scene.
import { Composition, registerRoot } from 'remotion';
import { Film } from './Film.jsx';
import { FPS, LENGTH } from './scene.js';

const SHAPES = { wide: [1920, 1080], tall: [1080, 1920], square: [1080, 1080] };

function Root() {
  return (
    <>
      {Object.entries(SHAPES).map(([id, [w, h]]) => (
        <Composition
          key={id}
          id={id}
          component={Film}
          width={w}
          height={h}
          fps={FPS}
          durationInFrames={Math.round(LENGTH * FPS)}
          defaultProps={{ shape: id, todoMark: true }}
        />
      ))}
    </>
  );
}

registerRoot(Root);
