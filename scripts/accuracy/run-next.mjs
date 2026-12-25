// pnpm accuracy:nextjs: the Next.js side of the trace accuracy audit (README.md section 5), kept apart
// from `pnpm accuracy` until the Next.js engine work lands, so the current suite stays green.
// Usage: node run-next.mjs [turbopack|webpack] [--json <file>]
import { writeFileSync } from 'node:fs';
import { NEXT_VARIANTS, readNextScenarios, runNextVariant } from './lib/next.mjs';

/**
 * Mismatches that are stated limits of V8 or Next.js rather than open engine work, each with its
 * reason. They print as KNOWN and don't fail the run. Everything else fails.
 */
const KNOWN = [
  {
    scenario: 'next-server-action',
    variant: 'webpack',
    kind: 'isolation',
    path: 'app/lab/actions.ts',
    line: 18,
    why: "next dev --webpack evaluates app/lab/actions.ts again on every action request, also after the warm-up action (the answer says 'limit (cold): POST /lab loaded app/lab/actions.ts'); its top level covers the 'export ' of slowAction's line 18, while slowAction's body stays 0 (CI on 3 systems and local, D-179)",
  },
  {
    scenario: 'next-try-catch-finally',
    kind: 'unknown',
    why: 'a line that ran shows as unknown, not as run: inside a try whose catch ran, code with no counter of its own may come after the throw (D-153)',
  },
];
const knownWhy = (variant, m) =>
  KNOWN.find(
    (k) =>
      (!k.scenario || k.scenario === m.scenario) &&
      k.kind === m.kind &&
      (!k.path || (k.path === m.path && k.line === m.line)) &&
      (!k.variant || k.variant === variant),
  )?.why;

const args = process.argv.slice(2);
const jsonAt = args.indexOf('--json');
const jsonFile = jsonAt >= 0 ? args[jsonAt + 1] : undefined;
const parts = args.filter((a, i) => !a.startsWith('--') && (jsonAt < 0 || i !== jsonAt + 1));
const variants = Object.keys(NEXT_VARIANTS).filter((v) => parts.length === 0 || parts.includes(v));

const scenarios = readNextScenarios();
const report = {};
let failures = 0;
for (const variant of variants) {
  let run;
  try {
    run = await runNextVariant(variant, scenarios, console.log);
  } catch (err) {
    console.log(`FAIL nextjs ${variant}: the run stopped: ${err?.message ?? err}`);
    failures++;
    report[variant] = { error: String(err?.stack ?? err) };
    continue;
  }
  report[variant] = run;
  for (const r of run.results) {
    for (const m of r.mismatches) m.known = knownWhy(variant, m);
    const open = r.mismatches.filter((m) => !m.stated && !m.known);
    const stated = r.mismatches.length - open.length;
    failures += open.length;
    console.log(
      `${open.length === 0 ? 'PASS' : 'FAIL'} nextjs ${variant} ${r.scenario} (${run.timings[r.scenario]} ms)${stated ? ` (${stated} stated limit differences)` : ''}`,
    );
    for (const m of r.mismatches)
      console.log(
        `    ${m.stated ? 'stated' : m.known ? 'KNOWN' : 'MISMATCH'} ${m.kind} ${m.path}:${m.line} expected ${m.expected}, got ${m.got}${m.text ? `   ${m.text}` : ''}`,
      );
  }
  console.log(
    `nextjs ${variant} timings: ready ${run.timings.ready} ms, warm-up ${run.timings.warm} ms, total ${run.timings.total} ms`,
  );
}
if (jsonFile) writeFileSync(jsonFile, JSON.stringify(report, null, 2));
console.log(
  failures === 0 ? '\nNEXTJS ACCURACY PASSED' : `\nNEXTJS ACCURACY FAILED (${failures} mismatches)`,
);
process.exit(failures === 0 ? 0 : 1);
