// Remotion entry: three compositions, one per frame shape, all 60 fps, all from one timeline.
import { Composition, registerRoot } from 'remotion';
import { Film } from './Film.jsx';
import { FPS, LENGTH } from './timeline.js';

const SHAPES = {
  wide: [1920, 1080],
  square: [1080, 1080],
  tall: [1080, 1920],
};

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
          defaultProps={{ sound: true }}
        />
      ))}
    </>
  );
}

registerRoot(Root);
