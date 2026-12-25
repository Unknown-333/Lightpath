// The film's look and motion language (RESEARCH.md): one palette, two eases, one base unit.
import { Easing, interpolate } from 'remotion';

// Lightpath's palette (brand/src/palette.mjs) and the hero theme of examples/invoices
// (src/theme-hero.css), which the drawn dashboard follows.
export const PAPER = '#fcf5ec';
export const PANEL = '#fffaf4';
export const LINE = '#e6dcef';
export const INDIGO = '#2b2684';
export const INDIGO_TINT = '#a19dd9';
export const MUTED = '#6f6aa8';
export const PINK = '#ff4f9f';
export const PINK_TINT = '#ffb3d2';
export const PLUM = '#2b0c52';
export const DUSK = '#2b1b6d'; // under the page: the x-ray layer
export const BRAND_SOFT = '#ece9fb';
export const GREEN = '#1f7a5c';
export const GREEN_SOFT = '#e3f4ec';
export const RED = '#c42a6e';
export const RED_SOFT = '#ffe6f1';
export const AMBER = '#8a5a12';
export const AMBER_SOFT = '#fbefd9';

export const SANS = "'Plex Sans', sans-serif";
export const MONO = "'Plex Mono', monospace";
export const MONO_W = 0.6; // IBM Plex Mono advance, in em

export const FPS = 60;
export { LENGTH } from './timeline.js';

// Two eases only. LAND: things arriving (decelerate, long soft tail). GLIDE: the camera and the
// lens (ease in and out, no overshoot anywhere: this is a calm, serious film).
export const LAND = Easing.bezier(0.16, 1, 0.3, 1);
export const GLIDE = Easing.bezier(0.45, 0, 0.2, 1);

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, p) => a + (b - a) * p;

/** 0..1 between a and b seconds. */
export const ramp = (t, a, b, easing = LAND) =>
  interpolate(t, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });

/**
 * Keyframed value: keys = [[time, value], ...] with value a number or array. Each segment eases
 * with GLIDE (or the key's own third entry), so every move starts and stops softly.
 */
export function keys(t, ks) {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    const [t1, v1, ease = GLIDE] = ks[i];
    const [t0, v0] = ks[i - 1];
    if (t <= t1) {
      const p = t1 === t0 ? 1 : ease(clamp((t - t0) / (t1 - t0)));
      return Array.isArray(v0) ? v0.map((a, j) => lerp(a, v1[j], p)) : lerp(v0, v1, p);
    }
  }
  return ks[ks.length - 1][1];
}
