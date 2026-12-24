// Drawing helpers for the promo film: type, panels, a browser frame around the real screenshots,
// and the motion curves. Everything returns SVG text. Pink marks lit things only: the click and
// the lines that ran.
import { INDIGO, INDIGO_TINT, PAPER, PINK, PINK_TINT } from '../src/palette.mjs';

export { INDIGO, INDIGO_TINT, PAPER, PINK, PINK_TINT };

export const SANS = 'Plex Sans, sans-serif';
export const MONO = 'Plex Mono, monospace';
export const MONO_W = 0.6; // IBM Plex Mono advance width, in em

let uid = 0;
export const id = (p) => `${p}${uid++}`;
export const resetIds = () => {
  uid = 0;
};

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** 0 before a, 1 after b, linear between. */
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const easeOut = (t) => 1 - (1 - t) ** 3;
export const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Entries finish in 8 frames at 30 fps, as measured in Apple's films (RESEARCH.md). */
export const ENTRY = 8 / 30;

const f = (n) => Number(n.toFixed(2));
export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function text(
  x,
  y,
  str,
  { size = 48, fill = INDIGO, font = SANS, weight = 600, anchor = 'start', spacing = 0 } = {},
) {
  const ls = spacing ? ` letter-spacing="${f(spacing * size)}"` : '';
  return `<text x="${f(x)}" y="${f(y)}" font-family="${font}" font-size="${f(size)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${ls} xml:space="preserve">${esc(str)}</text>`;
}

/** Several lines of the same style, `lh` apart, the first baseline at y. */
export const lines = (x, y, arr, opts = {}) =>
  arr.map((l, i) => text(x, y + i * (opts.lh ?? (opts.size ?? 48) * 1.2), l, opts)).join('');

/** A group that fades in and rises `rise` px over one entry, starting at `from` (scene seconds). */
export function enter(t, from, body, { rise = 18, dur = ENTRY } = {}) {
  const p = easeOut(prog(t, from, from + dur));
  if (p <= 0) return '';
  return `<g opacity="${f(p)}" transform="translate(0 ${f((1 - p) * rise)})">${body}</g>`;
}

/** A gentle push-in over the whole scene, about the frame centre. */
export function pushIn(t, dur, W, H, body, amount = 0.025) {
  const s = 1 + amount * easeInOut(clamp(t / dur));
  return `<g transform="translate(${f(W / 2)} ${f(H / 2)}) scale(${f(s * 10000) / 10000}) translate(${f(-W / 2)} ${f(-H / 2)})">${body}</g>`;
}

/** Mono font size that fits the longest line into width w, at most max. */
export const fitMono = (arr, w, max) => Math.min(max, w / (Math.max(...arr.map((l) => l.length)) * MONO_W));

/** A rounded panel. dark: indigo with paper text; else paper with an indigo edge. */
export function panel(x, y, w, h, { dark = false, r = 28 } = {}) {
  return dark
    ? `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}" fill="${INDIGO}"/>`
    : `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}" fill="${PAPER}" stroke="${INDIGO}" stroke-width="4"/>`;
}

/**
 * Mono lines in a panel. lit: indexes drawn as lit (pink tint bar, pink edge); dim: indexes drawn
 * in the indigo tint (code that did not run). shown: how many lines are visible yet (typing).
 */
export function monoLines(
  x,
  y,
  w,
  arr,
  { size, lh = size * 1.45, dark = false, lit = [], dim = [], shown = arr.length } = {},
) {
  const o = [];
  arr.forEach((l, i) => {
    if (i >= shown) return;
    const top = y + i * lh;
    const base = top + lh * 0.7;
    if (lit.includes(i)) {
      o.push(
        `<rect x="${f(x - 18)}" y="${f(top)}" width="${f(w + 36)}" height="${f(lh)}" fill="${PINK_TINT}"/>`,
      );
      o.push(`<rect x="${f(x - 18)}" y="${f(top)}" width="10" height="${f(lh)}" fill="${PINK}"/>`);
    }
    const fill = lit.includes(i) ? INDIGO : dim.includes(i) ? INDIGO_TINT : dark ? PAPER : INDIGO;
    o.push(text(x, base, l, { size, font: MONO, weight: lit.includes(i) ? 600 : 400, fill }));
  });
  return o.join('');
}

/**
 * A browser window drawn in code around a real screenshot (a <use> of an image in the page's
 * defs). crop: [x, y, w, h] of the screenshot in its own pixels; the window is w wide.
 */
export function browser(x, y, w, shot, { crop = [0, 0, shot.w, shot.h], url = 'localhost:5174' } = {}) {
  const s = w / crop[2];
  const ih = crop[3] * s;
  const bar = Math.max(44, w * 0.04);
  const h = bar + ih;
  const clip = id('clip');
  return `<defs><clipPath id="${clip}"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="22"/></clipPath></defs>
<rect x="${f(x + 14)}" y="${f(y + 16)}" width="${f(w)}" height="${f(h)}" rx="22" fill="${INDIGO_TINT}"/>
<g clip-path="url(#${clip})"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(bar)}" fill="${INDIGO}"/>
${[0, 1, 2].map((i) => `<circle cx="${f(x + bar * 0.5 + i * bar * 0.42)}" cy="${f(y + bar / 2)}" r="${f(bar * 0.12)}" fill="${INDIGO_TINT}"/>`).join('')}
${text(x + w / 2, y + bar * 0.66, url, { size: bar * 0.42, fill: PAPER, font: MONO, weight: 400, anchor: 'middle' })}
<svg x="${f(x)}" y="${f(y + bar)}" width="${f(w)}" height="${f(ih)}" viewBox="${crop.join(' ')}"><use href="#${shot.id}"/></svg></g>
<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="22" fill="none" stroke="${INDIGO}" stroke-width="4"/>`;
}

/** Where a point of the screenshot lands inside browser(x, y, w, shot, { crop }). */
export function shotPoint(x, y, w, shot, px, py, crop = [0, 0, shot.w, shot.h]) {
  const s = w / crop[2];
  const bar = Math.max(44, w * 0.04);
  return [x + (px - crop[0]) * s, y + bar + (py - crop[1]) * s, s];
}

/** The click: a pink ring that grows and fades, p from 0 to 1. */
export function clickRing(cx, cy, p, r0 = 18) {
  if (p <= 0 || p >= 1) return '';
  const e = easeOut(p);
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r0 + e * r0 * 2.4)}" fill="none" stroke="${PINK}" stroke-width="${f(10 * (1 - e) + 2)}"/>
<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r0 * 0.55)}" fill="${PINK}" opacity="${f(1 - e)}"/>`;
}

/** A pointer arrow with its tip at (x, y). */
export const pointer = (x, y, s = 1) =>
  `<path transform="translate(${f(x)} ${f(y)}) scale(${f(s)})" d="M0 0L0 46L12 35L21 56L30 52L21 32L37 32Z" fill="${PAPER}" stroke="${INDIGO}" stroke-width="4" stroke-linejoin="round"/>`;

/** A small numbered badge for the three moments. */
export function badge(x, y, n, size) {
  const r = size * 0.62;
  return `<circle cx="${f(x + r)}" cy="${f(y - size * 0.36)}" r="${f(r)}" fill="${INDIGO}"/>${text(x + r, y - size * 0.36 + size * 0.3, String(n), { size: size * 0.82, fill: PAPER, anchor: 'middle' })}`;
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

/** A brand logo, w wide, centred on cx with its top at y. */
export const logoAt = (logo, cx, y, w) =>
  `<g transform="translate(${f(cx - w / 2)} ${f(y)}) scale(${f((w / logo.w) * 10000) / 10000})">${logo.inner}</g>`;
