// The film: one Sequence per shot on the shared timeline. Each shot after the first starts a
// little early and is revealed behind a light beam that streaks across the cut; the beam is drawn
// over both. The score runs under it all.
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { Beam, revealPolygon } from './beam.jsx';
import { GRAIN, LeadContext } from './kit.jsx';
import * as S from './scenes.jsx';
import story from './story.json';
import { LEAD, SHOTS, TRANSITION } from './timeline.js';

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
  hookApp: S.HookApp,
  hookCode: S.HookCode,
  habit: S.Habit,
  name: S.Name,
  click: S.Click,
  trace: S.Trace,
  fix: S.Fix,
  check: S.Check,
  open: S.Open,
  follow: S.Follow,
  duo: S.Duo,
  login: S.Login,
  claim: S.Claim,
  end: S.End,
};

/** A shot revealed behind the beam while its transition runs, then shown whole. */
function Revealed({ deg, lead, children }) {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const p = frame / fps / TRANSITION;
  const clip = lead && p < 1 ? revealPolygon(W, H, deg, p) : undefined;
  return <AbsoluteFill style={clip ? { clipPath: clip } : undefined}>{children}</AbsoluteFill>;
}

export function Film({ sound = true, grain = true }) {
  const { fps } = useVideoConfig();
  GRAIN.on = grain !== false;
  const f = (s) => Math.round(s * fps);
  return (
    <AbsoluteFill style={{ backgroundColor: '#fcf5ec' }}>
      {SHOTS.map((s, i) => {
        const C = DRAW[s.name];
        const lead = i === 0 ? 0 : LEAD;
        const tail = i === SHOTS.length - 1 ? 0 : LEAD;
        return (
          <Sequence
            key={s.name}
            from={f(s.from - lead)}
            durationInFrames={f(s.dur + lead + tail)}
            name={s.name}
          >
            <LeadContext.Provider value={lead}>
              <Revealed deg={s.dir} lead={lead}>
                <C story={story} />
              </Revealed>
            </LeadContext.Provider>
          </Sequence>
        );
      })}
      {SHOTS.slice(1).map((s) => (
        <Sequence
          key={`beam-${s.name}`}
          from={f(s.from - LEAD)}
          durationInFrames={f(TRANSITION)}
          name={`beam ${s.name}`}
        >
          <Beam deg={s.dir} />
        </Sequence>
      ))}
      {sound ? <Audio src={staticFile('score.wav')} /> : null}
    </AbsoluteFill>
  );
}
