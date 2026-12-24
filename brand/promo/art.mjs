// Drawing helpers for the promo video: palette, speed lines, screen tone, bubbles and the two
// original characters (the path-mark mascot and the coding agent). Everything returns SVG text.
import { INDIGO, INDIGO_TINT, PAPER, PINK, PINK_TINT } from '../src/palette.mjs';

export { INDIGO, INDIGO_TINT, PAPER, PINK, PINK_TINT };
// Overprints from the brand palette (pink ink over indigo). Pink marks lit things only.
export const PLUM = '#2b0c52';
export const PINK_ON_TINT = '#a13187';

export const SANS = 'Plex Sans, sans-serif';
export const MONO = 'Plex Mono, monospace';
export const MONO_W = 0.6; // IBM Plex Mono advance width, in em

let uid = 0;
const id = (p) => `${p}${uid++}`;
export const resetIds = () => {
  uid = 0;
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** 0 before a, 1 after b, linear between. */
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const easeOut = (t) => 1 - (1 - t) ** 3;
export const easeIn = (t) => t ** 3;
export const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Overshoot pop used for bubbles and title words. */
export const pop = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c = 2.2;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};
/** Anime timing: characters move "on twos", 15 drawings a second inside a 30 fps video. */
export const twos = (t) => Math.floor(t * 15) / 15;

const f = (n) => Number(n.toFixed(2));
export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function text(
  x,
  y,
  str,
  { size = 48, fill = INDIGO, font = SANS, weight = 600, anchor = 'start', extra = '' } = {},
) {
  return `<text x="${f(x)}" y="${f(y)}" font-family="${font}" font-size="${f(size)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" xml:space="preserve" ${extra}>${esc(str)}</text>`;
}

/** Fit a design-size group into a rectangle, centred, uniform scale. */
export function place(dw, dh, [x, y, w, h], body) {
  const s = Math.min(w / dw, h / dh);
  return `<g transform="translate(${f(x + (w - dw * s) / 2)} ${f(y + (h - dh * s) / 2)}) scale(${f(s * 1000) / 1000})">${body}</g>`;
}

export const at = (x, y, s, body, rot = 0) =>
  `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) scale(${f(s * 1000) / 1000})">${body}</g>`;

/** Radial speed lines (the anime focus effect) around a centre, redrawn on twos. */
export function speedLines(W, H, cx, cy, { seed = 1, n = 90, inner = 0.32, color = INDIGO, width = 1 } = {}) {
  const r = rng(seed);
  const R = Math.hypot(W, H);
  const m = Math.min(W, H);
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = ((i + r() * 0.7) / n) * Math.PI * 2;
    const r0 = inner * m * (0.75 + r() * 0.6);
    const w = (3 + r() * 14) * width;
    const da = w / R;
    const p = (rad, ang) => `${f(cx + Math.cos(ang) * rad)} ${f(cy + Math.sin(ang) * rad)}`;
    d += `M${p(r0, a)}L${p(R, a - da)}L${p(R, a + da)}Z`;
  }
  return `<path d="${d}" fill="${color}"/>`;
}

/** Horizontal motion streaks behind a dashing character. */
export function streaks(x0, x1, y0, y1, { seed = 1, n = 22, color = INDIGO } = {}) {
  const r = rng(seed);
  let d = '';
  for (let i = 0; i < n; i++) {
    const y = lerp(y0, y1, r());
    const a = lerp(x0, x1, r() * 0.5);
    const b = a + (x1 - x0) * (0.25 + r() * 0.5);
    const h = 3 + r() * 6;
    d += `M${f(a)} ${f(y)}L${f(b)} ${f(y - h / 2)}L${f(b)} ${f(y + h / 2)}Z`;
  }
  return `<path d="${d}" fill="${color}"/>`;
}

/** Manga screen tone: a dot pattern in one ink. Returns [defs, fill url]. */
export function tone(r = 4, step = 18, color = INDIGO_TINT) {
  const pid = id('tone');
  return [
    `<pattern id="${pid}" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="${step / 2}" cy="${step / 2}" r="${r}" fill="${color}"/></pattern>`,
    `url(#${pid})`,
  ];
}

/** Paper with screen-tone bands in two corners. */
export function paperBackground(W, H) {
  const [d1, t1] = tone(2.5, 18);
  const [d2, t2] = tone(5, 18);
  const band = Math.min(W, H) * 0.12;
  return `<defs>${d1}${d2}</defs><rect width="${W}" height="${H}" fill="${PAPER}"/>
<path d="M0 0H${f(W * 0.5)}L0 ${f(H * 0.5)}Z" fill="${t1}"/><path d="M0 0H${f(W * 0.28)}L0 ${f(H * 0.28)}Z" fill="${t2}"/>
<path d="M${W} ${H}H${f(W * 0.5)}L${W} ${f(H * 0.5)}Z" fill="${t1}"/><path d="M${W} ${H}H${f(W * 0.72)}L${W} ${f(H * 0.72)}Z" fill="${t2}"/>
<rect x="${band / 6}" y="${band / 6}" width="${f(W - band / 3)}" height="${f(H - band / 3)}" fill="none" stroke="${INDIGO}" stroke-width="6"/>`;
}

/** Speech bubble with a tail. kind 'round' or 'shout' (spiky). Lines are already wrapped. */
export function bubble(
  x,
  y,
  w,
  h,
  lines,
  { tail = null, kind = 'round', size = 56, scale = 1, who = null } = {},
) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  let shape;
  if (kind === 'shout') {
    const n = 22;
    let d = '';
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const k = i % 2 ? 1 : 1.22;
      d += `${i ? 'L' : 'M'}${f(cx + (Math.cos(a) * w * k) / 2)} ${f(cy + (Math.sin(a) * h * k) / 2)}`;
    }
    shape = `<path d="${d}Z" fill="${PAPER}" stroke="${INDIGO}" stroke-width="9" stroke-linejoin="miter"/>`;
  } else {
    const t = tail
      ? `<path d="M${f(cx - w * 0.12)} ${f(cy)}L${f(tail[0])} ${f(tail[1])}L${f(cx + w * 0.12)} ${f(cy)}Z" fill="${PAPER}" stroke="${INDIGO}" stroke-width="9" stroke-linejoin="round"/>`
      : '';
    shape = `${t}<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(Math.min(h / 2, 60))}" fill="${PAPER}" stroke="${INDIGO}" stroke-width="9"/>${
      tail
        ? `<path d="M${f(cx - w * 0.12 + 9)} ${f(cy)}L${f(lerp(cx, tail[0], 0.55))} ${f(lerp(cy, tail[1], 0.55))}L${f(cx + w * 0.12 - 9)} ${f(cy)}Z" fill="${PAPER}"/>`
        : ''
    }`;
  }
  const lh = size * 1.22;
  const top = cy - ((lines.length - 1) * lh) / 2 + size * 0.36;
  const body = lines.map((l, i) => text(cx, top + i * lh, l, { size, anchor: 'middle' })).join('');
  const label = who
    ? `<rect x="${f(x + 34)}" y="${f(y - 30)}" width="${f(who.length * 22 + 40)}" height="52" rx="10" fill="${INDIGO}"/>${text(x + 54, y + 7, who, { size: 34, fill: PAPER })}`
    : '';
  return `<g transform="translate(${f(cx)} ${f(cy)}) scale(${f(scale)}) translate(${f(-cx)} ${f(-cy)})">${shape}${body}${label}</g>`;
}

// ---------------------------------------------------------------------------------------------
// The mascot: the Lightpath path mark as a character. Head = the pink click dot (lit), body = the
// path with one bend, foot = the end node. Origin is the head centre; the body reaches (336, 336).

export function mascot({
  eyes = 'open',
  mouth = 'smile',
  look = [0, 0],
  squash = 0,
  inverse = false,
  glow = 0,
} = {}) {
  const line = inverse ? PAPER : INDIGO;
  const body = inverse ? PAPER : INDIGO;
  const hl = inverse ? INDIGO_TINT : INDIGO_TINT;
  const R = 74;
  const sx = 1 + squash * 0.18;
  const sy = 1 - squash * 0.18;
  const path = 'M0 0L0 224A56 56 0 0 0 56 280L224 280';
  const out = [];
  if (glow > 0) {
    // Light rings: flat pink-tint bands, no blur (cel-style "glow").
    out.push(
      `<circle r="${f(R + 30 + glow * 26)}" fill="none" stroke="${PINK_TINT}" stroke-width="${f(10 + glow * 10)}"/>`,
    );
  }
  out.push(`<path d="${path}" fill="none" stroke="${line}" stroke-width="76" stroke-linejoin="round"/>`);
  out.push(`<rect x="214" y="214" width="132" height="132" rx="8" fill="${line}"/>`);
  out.push(`<path d="${path}" fill="none" stroke="${body}" stroke-width="56"/>`);
  out.push(`<rect x="224" y="224" width="112" height="112" fill="${body}"/>`);
  out.push(`<path d="M-14 120L-14 224" stroke="${hl}" stroke-width="9" stroke-linecap="round"/>`);
  out.push(`<path d="M244 244L244 300" stroke="${hl}" stroke-width="9" stroke-linecap="round"/>`);
  // lit upper stem (the light has already run through it), as in the logo mark
  out.push(
    `<path d="M0 0L0 140" stroke="${line}" stroke-width="76"/><path d="M0 0L0 136" stroke="${PINK}" stroke-width="56"/>`,
  );
  // head
  const cid = id('head');
  out.push(`<g transform="scale(${f(sx)} ${f(sy)})">`);
  out.push(`<clipPath id="${cid}"><circle r="${R}"/></clipPath>`);
  out.push(`<circle r="${R}" fill="${PINK}"/>`);
  out.push(`<circle cx="26" cy="28" r="${R}" fill="${PINK_ON_TINT}" clip-path="url(#${cid})" opacity="1"/>`);
  out.push(`<circle cx="6" cy="6" r="${R - 4}" fill="${PINK}" clip-path="url(#${cid})"/>`);
  out.push(`<ellipse cx="-34" cy="-38" rx="16" ry="10" transform="rotate(-35 -34 -38)" fill="${PAPER}"/>`);
  out.push(`<circle r="${R}" fill="none" stroke="${line}" stroke-width="10"/>`);
  out.push(face(eyes, mouth, look, line));
  out.push('</g>');
  return out.join('');
}

function face(eyes, mouth, [lx, ly], ink) {
  const o = [];
  const ex = 24;
  for (const s of [-1, 1]) {
    const x = s * ex + lx;
    const y = -6 + ly;
    if (eyes === 'closed') {
      o.push(
        `<path d="M${x - 12} ${y}L${x + 12} ${y}" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>`,
      );
    } else if (eyes === 'happy') {
      o.push(
        `<path d="M${x - 13} ${y + 6}Q${x} ${y - 14} ${x + 13} ${y + 6}" fill="none" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>`,
      );
    } else {
      o.push(`<ellipse cx="${x}" cy="${y}" rx="11" ry="19" fill="${ink}"/>`);
      o.push(
        `<circle cx="${x - 3}" cy="${y - 8}" r="5" fill="${PAPER}"/><circle cx="${x + 4}" cy="${y + 7}" r="2.5" fill="${PAPER}"/>`,
      );
      if (eyes === 'determined') {
        o.push(
          `<path d="M${x + s * 14} ${y - 34}L${x - s * 14} ${y - 22}" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>`,
        );
      }
    }
  }
  const my = 30 + ly;
  if (mouth === 'open') {
    o.push(`<path d="M${lx - 13} ${my - 3}Q${lx} ${my + 26} ${lx + 13} ${my - 3}Z" fill="${ink}"/>`);
  } else if (mouth === 'smile') {
    o.push(
      `<path d="M${lx - 10} ${my}Q${lx} ${my + 10} ${lx + 10} ${my}" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`,
    );
  } else {
    o.push(
      `<path d="M${lx - 8} ${my + 3}L${lx + 8} ${my + 3}" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`,
    );
  }
  return o.join('');
}

// ---------------------------------------------------------------------------------------------
// The coding agent: an original chibi character in a hoodie. Origin is the head centre.
// eyes: 'open' | 'spiral' | 'lit' (pink code lines reflected) | 'closed'; brows: 'calm' | 'worried' | 'sharp'.

export function agent({
  eyes = 'open',
  brows = 'calm',
  mouth = 'flat',
  look = [0, 0],
  sweat = false,
  bob = 0,
} = {}) {
  const o = [];
  o.push(`<g transform="translate(0 ${f(bob)})">`);
  // hoodie
  o.push(
    `<path d="M-160 175Q-200 260 -215 430L215 430Q200 260 160 175Q0 120 -160 175Z" fill="${INDIGO_TINT}" stroke="${INDIGO}" stroke-width="10" stroke-linejoin="round"/>`,
  );
  o.push(`<path d="M95 165Q170 220 190 430L215 430Q200 260 160 175Z" fill="${INDIGO}"/>`);
  o.push(`<path d="M-100 160Q0 250 100 160" fill="${PAPER}" stroke="${INDIGO}" stroke-width="10"/>`);
  o.push(
    `<path d="M-40 205L-50 300M40 205L50 300" stroke="${INDIGO}" stroke-width="7" stroke-linecap="round"/>`,
  );
  o.push(`<circle cx="-50" cy="306" r="9" fill="${PAPER}" stroke="${INDIGO}" stroke-width="5"/>`);
  o.push(`<circle cx="50" cy="306" r="9" fill="${PAPER}" stroke="${INDIGO}" stroke-width="5"/>`);
  // head
  o.push(`<ellipse cx="0" cy="0" rx="138" ry="130" fill="${PAPER}" stroke="${INDIGO}" stroke-width="10"/>`);
  o.push(
    `<path d="M-130 -20Q-110 40 -60 30Q0 -10 60 30Q110 40 130 -20L130 -60L-130 -60Z" fill="${INDIGO_TINT}" opacity="0.55"/>`,
  );
  // hair: spiky crown and bangs
  let d = '';
  const spikes = 11;
  for (let i = 0; i <= spikes; i++) {
    const a = Math.PI + (i / spikes) * Math.PI;
    const r = i % 2 ? 205 : 150;
    d += `${i ? 'L' : 'M'}${f(Math.cos(a) * r * 0.98)} ${f(Math.sin(a) * r * 0.92 - 20)}`;
  }
  d += 'L150 10L120 -30L100 30L60 -40L30 20L0 -45L-35 25L-60 -40L-100 30L-120 -30L-150 10Z';
  o.push(`<path d="${d}" fill="${INDIGO}" stroke="${INDIGO}" stroke-width="10" stroke-linejoin="round"/>`);
  o.push(
    `<path d="M-90 -120Q-40 -150 10 -135" fill="none" stroke="${INDIGO_TINT}" stroke-width="12" stroke-linecap="round"/>`,
  );
  // eyes
  const [lx, ly] = look;
  for (const s of [-1, 1]) {
    const x = s * 58;
    const y = 30;
    if (eyes === 'closed') {
      o.push(
        `<path d="M${x - 30} ${y}Q${x} ${y + 16} ${x + 30} ${y}" fill="none" stroke="${INDIGO}" stroke-width="9" stroke-linecap="round"/>`,
      );
      continue;
    }
    o.push(
      `<ellipse cx="${x}" cy="${y}" rx="34" ry="44" fill="${PAPER}" stroke="${INDIGO}" stroke-width="7"/>`,
    );
    if (eyes === 'spiral') {
      let sp = `M${x} ${y}`;
      for (let k = 1; k < 40; k++) {
        const a = k * 0.55;
        const r = k * 0.72;
        sp += `L${f(x + Math.cos(a) * r)} ${f(y + Math.sin(a) * r)}`;
      }
      o.push(`<path d="${sp}" fill="none" stroke="${INDIGO}" stroke-width="5" stroke-linecap="round"/>`);
    } else {
      const ix = x + lx;
      const iy = y + 4 + ly;
      o.push(`<ellipse cx="${ix}" cy="${iy}" rx="25" ry="35" fill="${INDIGO}"/>`);
      o.push(`<ellipse cx="${ix}" cy="${iy + 14}" rx="17" ry="15" fill="${PLUM}"/>`);
      if (eyes === 'lit') {
        // the lit trace lines reflected in the eye
        o.push(`<rect x="${ix - 16}" y="${iy - 4}" width="30" height="7" fill="${PINK}"/>`);
        o.push(`<rect x="${ix - 16}" y="${iy + 7}" width="20" height="7" fill="${PINK}"/>`);
      }
      o.push(
        `<circle cx="${ix - 9}" cy="${iy - 15}" r="10" fill="${PAPER}"/><circle cx="${ix + 9}" cy="${iy + 16}" r="4.5" fill="${PAPER}"/>`,
      );
    }
    // upper lash
    o.push(
      `<path d="M${x - 38} ${y - 30}Q${x} ${y - 56} ${x + 38} ${y - 30}" fill="none" stroke="${INDIGO}" stroke-width="11" stroke-linecap="round"/>`,
    );
    const by = y - 70;
    if (brows === 'worried') {
      o.push(
        `<path d="M${x + s * 28} ${by + 10}L${x - s * 24} ${by - 4}" stroke="${INDIGO}" stroke-width="9" stroke-linecap="round"/>`,
      );
    } else if (brows === 'sharp') {
      o.push(
        `<path d="M${x + s * 30} ${by - 10}L${x - s * 26} ${by + 8}" stroke="${INDIGO}" stroke-width="10" stroke-linecap="round"/>`,
      );
    } else {
      o.push(
        `<path d="M${x - 24} ${by}Q${x} ${by - 10} ${x + 24} ${by}" fill="none" stroke="${INDIGO}" stroke-width="8" stroke-linecap="round"/>`,
      );
    }
  }
  // mouth
  if (mouth === 'open')
    o.push(
      `<path d="M-18 88Q0 122 18 88Z" fill="${INDIGO}" stroke="${INDIGO}" stroke-width="6" stroke-linejoin="round"/>`,
    );
  else if (mouth === 'grin')
    o.push(
      `<path d="M-30 84Q0 124 30 84Z" fill="${PAPER}" stroke="${INDIGO}" stroke-width="7" stroke-linejoin="round"/>`,
    );
  else if (mouth === 'wobble')
    o.push(
      `<path d="M-22 96Q-11 86 0 96Q11 106 22 96" fill="none" stroke="${INDIGO}" stroke-width="7" stroke-linecap="round"/>`,
    );
  else o.push(`<path d="M-14 94L14 94" stroke="${INDIGO}" stroke-width="7" stroke-linecap="round"/>`);
  if (sweat) {
    o.push(
      `<path d="M150 -70Q172 -30 160 -10Q146 4 134 -12Q126 -30 150 -70Z" fill="${PAPER}" stroke="${INDIGO}" stroke-width="7" stroke-linejoin="round"/>`,
    );
  }
  o.push('</g>');
  return o.join('');
}

/** A laptop seen from behind (no logo), placed in front of the agent. */
export function laptop() {
  return `<path d="M-200 470L-170 350L170 350L200 470Z" fill="${INDIGO_TINT}" stroke="${INDIGO}" stroke-width="10" stroke-linejoin="round"/>
<path d="M-150 368L-126 384" stroke="${PAPER}" stroke-width="8" stroke-linecap="round"/>
<rect x="-270" y="462" width="540" height="26" rx="8" fill="${INDIGO_TINT}" stroke="${INDIGO}" stroke-width="8"/>`;
}

/** Inline SVG of a brand file's paths (drops the outer <svg> and <title>). */
export function svgInner(src) {
  const vb = /viewBox="([^"]+)"/.exec(src)[1].split(/\s+/).map(Number);
  const inner = src
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '');
  return { w: vb[2], h: vb[3], inner };
}
