// Optional scene, OFF by default: "+ Playwright MCP". The feature it names is not merged yet, so the
// default build leaves it out. Turn it on with: pnpm promo:build --with-playwright-mcp
// (outputs then go to docs/media/promo/with-playwright-mcp/). Check SUBLINE against the merged
// feature before using these files anywhere.
import { INDIGO, mascot, PAPER, PLUM, pop, prog, speedLines, text, twos } from '../art.mjs';

const HEADLINE = '+ Playwright MCP';
const SUBLINE = 'trace the clicks it makes';

function draw({ t, W, H, shape }) {
  const T = twos(t);
  const size = shape === 'wide' ? 150 : 120;
  const q = pop(prog(t, 0.1, 0.4));
  const q2 = pop(prog(t, 0.5, 0.8));
  const s = Math.min(W, H) / 1400;
  const cy = H / 2 - (shape === 'tall' ? 260 : 60);
  return `<rect width="${W}" height="${H}" fill="${INDIGO}"/>
${speedLines(W, H, W / 2, cy, { seed: Math.floor(T * 15) + 61, color: PLUM, inner: 0.3 })}
<g transform="translate(${W / 2} ${cy}) scale(${q}) skewX(-8)">${text(0, 0, HEADLINE, { size, fill: PAPER, anchor: 'middle' })}</g>
<g transform="translate(${W / 2} ${cy + size * 0.95}) scale(${q2})">${text(0, 0, SUBLINE, { size: size * 0.42, fill: PAPER, anchor: 'middle', weight: 400 })}</g>
<g transform="translate(${W / 2 - 168 * s} ${H - 420 * s - 60}) scale(${s})">${mascot({ eyes: 'happy', mouth: 'open', inverse: true })}</g>`;
}

export const playwrightMcpScene = { name: 'playwright-mcp', dur: 2.6, draw };
