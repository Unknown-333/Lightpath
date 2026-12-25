// "Follow the light": one continuous take. A world (page, request, code, end card) under a spring
// camera; the light runs through it; two lines of words and the end card are the only words.
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { App, buttonAt } from './App.jsx';
import { CodePanel, TraceLabel } from './Code.jsx';
import { EndMark, LightDefs, MarkHead, Thread } from './Light.jsx';
import { EXIT, INDIGO, LAND, life, MONO, MOVE, MUTED, PAPER, PINK, ramp, SANS } from './motion.js';
import { lockupPlace, scene, T } from './scene.js';
import story from './story.json';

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

const LINE1 = 'Playwright shows your agent the page.';
const LINE2 = 'Lightpath shows it the code that ran.';

function Words({ S, t }) {
  const { y, size } = S.L.words;
  const w = (text, [a, b]) => {
    const k = ramp(t, a, a + 0.7);
    const out = ramp(t, b, b + 0.45, EXIT);
    if (k <= 0 || out >= 1) return null;
    return (
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: y - size * 0.6 + (1 - k) * 14 - out * 8,
          textAlign: 'center',
          font: `600 ${size}px ${SANS}`,
          letterSpacing: '-0.022em',
          color: INDIGO,
          opacity: k * (1 - out),
          padding: '0 48px',
        }}
      >
        {text}
      </div>
    );
  };
  // a band of paper behind the words, so the take can move under them
  const band = Math.max(
    life(t, T.line1[0], T.line1[1], 0.5, 0.4),
    life(t, T.line2[0] - 0.2, T.line2[1], 0.5, 0.45),
  );
  return (
    <>
      {band > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: y + size * 1.9,
            opacity: band,
            background: `linear-gradient(to bottom, ${PAPER} 0%, ${PAPER} ${Math.round(((y + size * 0.7) / (y + size * 1.9)) * 100)}%, rgba(252,245,236,0) 100%)`,
          }}
        />
      ) : null}
      {w(LINE1, T.line1)}
      {w(LINE2, T.line2)}
    </>
  );
}

/** The pointer is drawn at screen size (a real cursor does not grow with the camera). */
function Pointer({ S, t, cam, W }) {
  const [bx, by] = buttonAt(S);
  const legs = [
    { a: T.pointerIn[0], b: T.pointerIn[1], press: T.press, from: [bx + 300, by + 330], out: T.lift - 0.05 },
    { a: T.pointer2[0], b: T.pointer2[1], press: T.press2, from: [bx + 160, by + 200], out: T.born2 + 0.25 },
  ];
  const leg = legs.find((l) => t >= l.a - 0.3 && t < l.out + 0.5);
  if (!leg) return null;
  const k = ramp(t, leg.a, leg.b, MOVE);
  const arc = Math.sin(Math.PI * k) * 40;
  const wx = bx + 10 + (leg.from[0] - bx - 10) * (1 - k) + arc;
  const wy = by + 6 + (leg.from[1] - by - 6) * (1 - k) - arc * 0.4;
  const sx = W / 2 + (wx - cam.x) * cam.z;
  const sy = cam.sy + (wy - cam.y) * cam.z;
  const op = ramp(t, leg.a - 0.3, leg.a + 0.1) * (1 - ramp(t, leg.out, leg.out + 0.4));
  const press = life(t, leg.press, leg.press + 0.08, 0.06, 0.18);
  const ring = ramp(t, leg.press, leg.press + 0.6, LAND);
  const s = (S.L.shape === 'wide' ? 1.25 : 1.45) * (1 - 0.12 * press);
  return (
    <>
      {t >= leg.press && ring < 1 ? (
        <div
          style={{
            position: 'absolute',
            left: sx - 10 - 46 * ring,
            top: sy - 6 - 46 * ring,
            width: 92 * ring,
            height: 92 * ring,
            borderRadius: '50%',
            boxShadow: `0 0 0 2px rgba(255,79,159,${0.7 * (1 - ring)})`,
          }}
        />
      ) : null}
      <svg
        width={40 * s}
        height={40 * s}
        viewBox="0 0 40 40"
        style={{ position: 'absolute', left: sx - 9 * s, top: sy - 5 * s, opacity: op, overflow: 'visible' }}
        aria-hidden="true"
      >
        <path
          d="M9 5 L9 30 L15.2 24.4 L19.4 33.6 L23.4 31.8 L19.3 22.8 L27.6 22.4 Z"
          fill={INDIGO}
          stroke={PAPER}
          strokeWidth="2.2"
          strokeLinejoin="round"
          style={{ filter: 'drop-shadow(0 3px 5px rgba(43,38,132,0.3))' }}
        />
      </svg>
    </>
  );
}

function Request({ S, t, run }) {
  const { req } = S.L;
  // the request line is revealed by the light as it passes, and stays
  const wide = S.L.shape === 'wide';
  const r = run.route;
  const reveal = wide
    ? ramp(run.s(t), r.at.reqStart, r.at.reqEnd - 90, (x) => x)
    : ramp(run.s(t), r.at.reqStart, r.at.reqEnd, (x) => x);
  const reveal2 = S.run2.s(t) > S.run2.route.at.reqStart ? 1 : 0;
  const k =
    t < T.reset[0]
      ? reveal
      : t < T.born2
        ? 1 - ramp(t, T.reset[0], T.reset[1])
        : reveal2 * ramp(t, T.born2 + 0.3, T.L14b);
  // it steps back while the hero holds, so the frame keeps one subject
  const fade =
    (1 - ramp(t, T.fadeApp[0], T.fadeApp[1], MOVE)) * (1 - life(t, T.arc[1] - 0.4, T.reset[0], 0.8, 0.5));
  const text = story.request;
  // wide: the light reads it one whole character at a time (never half a glyph)
  const n = wide ? k * text.length : text.length;
  return (
    <div
      style={{
        position: 'absolute',
        left: req.x,
        top: req.y - req.size * 0.65,
        font: `400 ${req.size}px ${MONO}`,
        color: INDIGO,
        whiteSpace: 'pre',
        opacity: wide ? fade : fade * k,
        transform: wide ? undefined : `translateX(${(1 - LAND(k)) * -12}px)`,
      }}
    >
      {[...text].map((ch, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: one fixed string, a character per position
          key={i}
          style={{ opacity: Math.min(1, Math.max(0, n - i)), color: ch === '→' ? MUTED : INDIGO }}
        >
          {ch}
        </span>
      ))}
    </div>
  );
}

function EndWords({ S, t }) {
  const { end, shape } = S.L;
  const wide = shape === 'wide';
  const lock = lockupPlace(S.L);
  const top = lock.y + lock.h;
  const item = (at, dy, node) => {
    const k = ramp(t, at, at + 0.7);
    if (k <= 0) return null;
    return (
      <div
        style={{
          position: 'absolute',
          left: end.x - 1000,
          width: 2000,
          top: top + dy + (1 - k) * 12,
          textAlign: 'center',
          opacity: k,
        }}
      >
        {node}
      </div>
    );
  };
  const tag = wide ? 30 : 38;
  const cmd = wide ? 27 : 29;
  const url = wide ? 24 : 30;
  return (
    <>
      {item(
        T.tagline,
        wide ? 44 : 64,
        <span style={{ font: `400 ${tag}px ${SANS}`, color: MUTED, letterSpacing: '-0.01em' }}>
          No changes to your app.
        </span>,
      )}
      {item(
        T.install,
        wide ? 128 : 170,
        <span
          style={{
            display: 'inline-block',
            font: `400 ${cmd}px ${MONO}`,
            color: INDIGO,
            padding: wide ? '18px 30px' : '22px 30px',
            borderRadius: 16,
            background: '#fffdf9',
            boxShadow: '0 0 0 1px rgba(43,38,132,0.12), 0 18px 40px -18px rgba(43,38,132,0.35)',
            whiteSpace: 'pre',
          }}
        >
          {story.install}
        </span>,
      )}
      {item(
        T.repo,
        wide ? 250 : 320,
        <span style={{ font: `600 ${url}px ${SANS}`, color: INDIGO }}>{story.repoUrl}</span>,
      )}
    </>
  );
}

export function Film({ shape = 'wide', todoMark = true }) {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const S = scene(shape);
  const cam = S.cam(t);
  const trail1 = 1 - ramp(t, T.reset[0], T.reset[1], MOVE);
  const trail2 = 1 - ramp(t, T.end + 0.1, T.end + 0.8, MOVE);
  // in the hero the arc breathes, slowly, and nothing else moves but the camera
  const pulse =
    t > T.arc[1] && t < T.toFix
      ? 0.8 + 0.35 * (0.5 - 0.5 * Math.cos(((t - T.arc[1]) * 2 * Math.PI) / 2.8))
      : 1;
  const world = `translate(${W / 2}px, ${cam.sy}px) scale(${cam.z}) translate(${-cam.x}px, ${-cam.y}px)`;
  return (
    <AbsoluteFill style={{ background: PAPER, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 1,
          height: 1,
          transformOrigin: '0 0',
          transform: world,
        }}
      >
        <App S={S} t={t} />
        <Request S={S} t={t} run={S.run1} />
        <CodePanel S={S} t={t} />
        <TraceLabel S={S} t={t} />
        <EndWords S={S} t={t} />
        <svg
          style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
          width="1"
          height="1"
          aria-hidden="true"
        >
          <LightDefs />
          <Thread run={S.run1} t={t} born={T.born} opacity={trail1} pulse={pulse} />
          <Thread run={S.run2} t={t} born={T.born2} opacity={trail2} />
          <Thread run={S.run3} t={t} born={T.end} opacity={1 - ramp(t, T.dot, T.dot + 0.5)} width={4} />
          <EndMark S={S} t={t} />
          <MarkHead S={S} t={t} />
        </svg>
      </div>
      <Pointer S={S} t={t} cam={cam} W={W} H={H} />
      <Words S={S} t={t} />
      {todoMark && story.after.todo && t > T.tick[0] - 0.5 && t < T.end + 0.5 ? (
        <div
          style={{
            position: 'absolute',
            right: 24,
            bottom: 24,
            font: `600 18px ${MONO}`,
            color: PAPER,
            background: PINK,
            padding: '6px 12px',
            borderRadius: 8,
          }}
        >
          TODO: after-fix numbers are a placeholder until the Kestrel re-capture
        </div>
      ) : null}
    </AbsoluteFill>
  );
}
