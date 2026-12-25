// The v5 edit: one Sequence per shot, hard cuts only, the narration as captions on top. A LIFE
// shot shows the owner's phone clip when the build found one (props.life), graded and with a
// little grain; otherwise its stand-in. The sound is mixed after the render (mix.mjs).
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  OffthreadVideo,
  Sequence,
  staticFile,
  useVideoConfig,
} from 'remotion';
import { GRAIN, Grain } from '../../src/kit.jsx';
import * as S from './scenes.jsx';
import story from './story.json';
import { HOOK, SHOTS } from './timeline.js';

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
  hook: S.Hook,
  asked: S.Asked,
  reads: S.Reads,
  mug: S.Mug,
  ask: S.Ask,
  eyes: S.Eyes,
  init: S.Init,
  clicks: S.Clicks,
  ran: S.Ran,
  missed: S.Missed,
  aside: S.Aside,
  fixed: S.Fixed,
  leanback: S.LeanBack,
  end: S.End,
  logo: S.Logo,
};

/** A phone clip, cover-cropped to the frame, with the script's LIFE grade: muted, lifted blacks, warm highlights, fine grain. */
function LifeClip({ file }) {
  const { width: W, height: H } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: '#1c1730' }}>
      <OffthreadVideo
        src={staticFile(`life/${file}`)}
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          filter: 'saturate(0.82) contrast(0.9) brightness(1.04) sepia(0.08)',
        }}
      />
      <AbsoluteFill>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
          <title>grain</title>
          <Grain W={W} H={H} opacity={0.1} dark />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

export function Film({ life = {} }) {
  const { fps } = useVideoConfig();
  GRAIN.on = true; // only LifeClip draws grain; no screen shot does
  const f = (s) => Math.round(s * fps);
  return (
    <AbsoluteFill style={{ backgroundColor: '#fcf5ec' }}>
      {SHOTS.map((s) => {
        const C = DRAW[s.name];
        const clip = s.life && life[s.life];
        return (
          <Sequence key={s.name} from={f(s.from)} durationInFrames={f(s.dur)} name={`${s.n} ${s.name}`}>
            {clip ? <LifeClip file={clip} /> : <C story={story} />}
            {/* shot 1's line waits for the click, so it never says "Paid" before it is */}
            <S.Caption text={s.caption} from={s.name === 'hook' ? HOOK.press + 0.15 : 0} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
