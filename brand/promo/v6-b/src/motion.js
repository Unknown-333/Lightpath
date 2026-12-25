// The film's motion language, in one place (RESEARCH.md, "Motion language"): one landing ease,
// one exit ease, one move ease, a critically damped spring camera, and a path sampler for the
// light. Every value is a function of time, so any frame renders on its own.
import { Easing } from 'remotion';

export const PAPER = '#fcf5ec';
export const INDIGO = '#2b2684';
export const INDIGO_TINT = '#a19dd9';
export const PINK = '#ff4f9f';
export const PINK_TINT = '#ffb3d2';
export const PANEL = '#fffcf8';
export const MUTED = '#6f6aa8';
export const HAIR = 'rgba(43, 38, 132, 0.09)';
export const SANS = "'Plex Sans', sans-serif";
export const MONO = "'Plex Mono', monospace";

// Enter: decelerate into rest. Exit: accelerate away. Move: symmetric.
export const LAND = Easing.bezier(0.16, 1, 0.3, 1);
export const EXIT = Easing.bezier(0.7, 0, 0.84, 0);
export const MOVE = Easing.bezier(0.65, 0, 0.35, 1);
// The light's travel: a soft start, a long even cruise, a soft stop.
export const CRUISE = Easing.bezier(0.42, 0, 0.3, 1);
export const LINEAR = (x) => x;

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
/** 0..1 between times a and b, eased. */
export const ramp = (t, a, b, ease = LAND) => (t <= a ? 0 : t >= b ? 1 : ease((t - a) / (b - a)));
/** A value that goes in over [a, a+inDur] and out over [b, b+outDur]. */
export const life = (t, a, b, inDur = 0.5, outDur = 0.35) =>
  ramp(t, a, a + inDur) * (1 - ramp(t, b, b + outDur, EXIT));

export function mix(c1, c2, k) {
  const p = (c) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  const a = p(c1);
  const b = p(c2);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], clamp(k)))).join(',')})`;
}

/** A path for the light: straight lines and cubic curves, sampled into a polyline with arc lengths. */
export class Route {
  constructor(x, y) {
    this.pts = [[x, y]];
    this.marks = {};
  }
  get last() {
    return this.pts[this.pts.length - 1];
  }
  mark(name) {
    this.marks[name] = this.pts.length - 1;
    return this;
  }
  line(x, y) {
    const [x0, y0] = this.last;
    const n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / 8));
    for (let i = 1; i <= n; i++) this.pts.push([lerp(x0, x, i / n), lerp(y0, y, i / n)]);
    return this;
  }
  cubic(c1x, c1y, c2x, c2y, x, y) {
    const [x0, y0] = this.last;
    const n = 64;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const a = (1 - u) ** 3;
      const b = 3 * (1 - u) ** 2 * u;
      const c = 3 * (1 - u) * u * u;
      const d = u ** 3;
      this.pts.push([a * x0 + b * c1x + c * c2x + d * x, a * y0 + b * c1y + c * c2y + d * y]);
    }
    return this;
  }
  /** A quarter-round corner from the current point to (x, y), leaving along the first axis. */
  corner(x, y, horizontalFirst = true) {
    const [x0, y0] = this.last;
    const k = 0.5523;
    return horizontalFirst
      ? this.cubic(x0 + (x - x0) * k, y0, x, y - (y - y0) * k, x, y)
      : this.cubic(x0, y0 + (y - y0) * k, x - (x - x0) * k, y, x, y);
  }
  done() {
    this.len = [0];
    for (let i = 1; i < this.pts.length; i++) {
      const [ax, ay] = this.pts[i - 1];
      const [bx, by] = this.pts[i];
      this.len.push(this.len[i - 1] + Math.hypot(bx - ax, by - ay));
    }
    this.total = this.len[this.len.length - 1];
    this.at = Object.fromEntries(Object.entries(this.marks).map(([k, i]) => [k, this.len[i]]));
    return this;
  }
  /** Index of the last point at or before arc length s. */
  index(s) {
    let lo = 0;
    let hi = this.len.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.len[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  point(s) {
    const c = clamp(s, 0, this.total);
    const i = this.index(c);
    if (i >= this.pts.length - 1) return this.pts[this.pts.length - 1];
    const k = (c - this.len[i]) / (this.len[i + 1] - this.len[i] || 1);
    return [lerp(this.pts[i][0], this.pts[i + 1][0], k), lerp(this.pts[i][1], this.pts[i + 1][1], k)];
  }
  /** SVG path data from arc length s0 to s1. */
  d(s0, s1) {
    if (s1 <= s0) return '';
    const i0 = this.index(s0);
    const i1 = this.index(s1);
    const p0 = this.point(s0);
    const p1 = this.point(s1);
    let out = `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}`;
    for (let i = i0 + 1; i <= i1; i++) out += `L${this.pts[i][0].toFixed(1)} ${this.pts[i][1].toFixed(1)}`;
    return `${out}L${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`;
  }
}

/** Where the light's head is along a route over time: keys are [time, mark or length, ease into it]. */
export function schedule(route, keys) {
  const ks = keys.map(([t, at, ease = CRUISE]) => [t, typeof at === 'string' ? route.at[at] : at, ease]);
  for (const [, s] of ks) if (s === undefined) throw new Error('schedule: unknown mark');
  const s = (t) => {
    if (t <= ks[0][0]) return ks[0][1];
    for (let i = 1; i < ks.length; i++) {
      const [ta, sa] = ks[i - 1];
      const [tb, sb, ease] = ks[i];
      if (t <= tb) return lerp(sa, sb, ease((t - ta) / (tb - ta)));
    }
    return ks[ks.length - 1][1];
  };
  return { route, s, t0: ks[0][0], t1: ks[ks.length - 1][0], head: (t) => route.point(s(t)) };
}

/**
 * The camera: a critically damped spring that chases a target (x, y, log zoom, screen y of the
 * focus). Simulated from frame 0 at 240 Hz, once per tab, so every frame gets the same answer.
 */
export function springTrack(target, length, { response = 0.6, zoomResponse = 0.75 } = {}) {
  const dt = 1 / 240;
  const w = (2 * Math.PI) / response;
  const wz = (2 * Math.PI) / zoomResponse;
  const t0 = target(0);
  const st = { x: t0.x, y: t0.y, lz: Math.log(t0.z), sy: t0.sy };
  const v = { x: 0, y: 0, lz: 0, sy: 0 };
  const out = [];
  const n = Math.ceil(length / dt) + 2;
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    out.push({ x: st.x, y: st.y, z: Math.exp(st.lz), sy: st.sy });
    const g = target(t);
    const goal = { x: g.x, y: g.y, lz: Math.log(g.z), sy: g.sy };
    for (const k of ['x', 'y', 'lz', 'sy']) {
      const ww = k === 'lz' ? wz : w;
      const a = ww * ww * (goal[k] - st[k]) - 2 * ww * v[k];
      v[k] += a * dt;
      st[k] += v[k] * dt;
    }
  }
  return (t) => {
    const f = clamp(t / dt, 0, out.length - 1);
    const i = Math.floor(f);
    const k = f - i;
    const a = out[i];
    const b = out[Math.min(i + 1, out.length - 1)];
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), sy: lerp(a.sy, b.sy, k) };
  };
}
