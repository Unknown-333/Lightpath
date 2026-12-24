// The film: one Sequence per shot on the shared timeline, the score under it.
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  Sequence,
  staticFile,
  useVideoConfig,
} from 'remotion';
import { GRAIN } from './kit.jsx';
import { App, Ask, Bug, Hook, Name } from './shots-a.jsx';
import { Compare, Duo, End, Fix, Run } from './shots-b.jsx';
import story from './story.json';
import { SHOTS } from './timeline.js';

// The brand's fonts (IBM Plex, SIL OFL), loaded before frame 0 so text measures right.
const FONTS = [
  ['Plex Sans', 400, 'ibm-plex-sans-latin-400-normal.woff2'],
  ['Plex Sans', 600, 'ibm-plex-sans-latin-600-normal.woff2'],
  ['Plex Mono', 400, 'ibm-plex-mono-latin-400-normal.woff2'],
  ['Plex Mono', 600, 'ibm-plex-mono-latin-600-normal.woff2'],
];
if (typeof document !== 'undefined' && !document.getElementById('lp-fonts')) {
  const handle = delayRender('fonts');
  const style = document.createElement('style');
  style.id = 'lp-fonts';
  style.textContent = FONTS.map(
    ([fam, w, file]) =>
      `@font-face{font-family:'${fam}';font-weight:${w};src:url(${staticFile(`fonts/${file}`)}) format('woff2')}`,
  ).join('\n');
  document.head.appendChild(style);
  Promise.all(FONTS.map(([fam, w]) => document.fonts.load(`${w} 40px '${fam}'`)))
    .then(() => continueRender(handle))
    .catch(() => continueRender(handle));
}

const DRAW = {
  hook: Hook,
  ask: Ask,
  app: App,
  bug: Bug,
  name: Name,
  run: Run,
  fix: Fix,
  compare: Compare,
  duo: Duo,
  end: End,
};

export function Film({ sound = true, grain = true }) {
  const { fps } = useVideoConfig();
  GRAIN.on = grain !== false;
  return (
    <AbsoluteFill style={{ backgroundColor: '#2b0c52' }}>
      {SHOTS.map((s) => {
        const C = DRAW[s.name];
        return (
          <Sequence
            key={s.name}
            from={Math.round(s.from * fps)}
            durationInFrames={Math.round(s.dur * fps)}
            name={s.name}
          >
            <C story={story} />
          </Sequence>
        );
      })}
      {sound ? <Audio src={staticFile('score.wav')} /> : null}
    </AbsoluteFill>
  );
}
