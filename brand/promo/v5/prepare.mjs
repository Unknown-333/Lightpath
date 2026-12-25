// Gathers everything the v5 film shows from files in the repo, and stops if a line it needs is
// missing or has changed: the real runs on examples/invoices (v5/real, made by
// `node brand/promo/capture.mjs --out brand/promo/v5/real --scale 2`), a real agent run without
// Lightpath (real/agent-reads.txt), the real `init` output (real/init.txt), examples/invoices'
// own code, and the brand's logo and fonts. Writes src/story.json and copies images and fonts into
// public/. Nothing that looks like tool output is typed into the scenes; it all comes through here.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { line, lockup } from '../prepare.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const pub = join(here, 'public');
const real = (f) => join(here, 'real', f);
const read = (f) => readFileSync(real(f), 'utf8').replace(/\r/g, '').split('\n');
/** The lines of a real/ text file that are not # comments. */
const body = (f) => read(f).filter((l) => l && !l.startsWith('#'));

export function prepare() {
  mkdirSync(join(pub, 'fonts'), { recursive: true });
  mkdirSync(join(pub, 'real'), { recursive: true });
  for (const f of [
    'ibm-plex-sans-latin-400-normal.woff2',
    'ibm-plex-sans-latin-600-normal.woff2',
    'ibm-plex-mono-latin-400-normal.woff2',
    'ibm-plex-mono-latin-600-normal.woff2',
  ])
    copyFileSync(join(repo, 'site/src/fonts', f), join(pub, 'fonts', f));

  const meta = JSON.parse(readFileSync(real('capture.json'), 'utf8'));
  if (!meta.ok || !meta.ledgerRestored) throw new Error('v5/real/capture.json: the capture did not finish');
  const m1 = read('1-run_action.txt');
  const b1 = m1.slice(m1.findIndex((l) => /^POST \/api\/invoices\/INV-2041\/pay /.test(l)));
  const getSummary = line(b1, /^ {4}getSummary 14-28 ×1 not run: 16-27$/, '1-run_action.txt').trim();
  const m2 = read('2-compare.txt');
  const nowRuns = line(
    m2,
    /^ {2}server\/services\/ledger\.ts getSummary: now runs 16-27$/,
    '2-compare.txt',
  ).trim();
  line(m2, /^ {4}getSummary 14-28 ×1$/, '2-compare.txt'); // after the fix every line of it ran

  // getSummary as the first trace ran it: examples/invoices with the demo bug planted
  const FIX_LINE = '  summaryCache = null; // the totals changed\n';
  const ledger = readFileSync(join(repo, 'examples/invoices/server/services/ledger.ts'), 'utf8').replace(
    /\r/g,
    '',
  );
  if (!ledger.includes(FIX_LINE)) throw new Error('ledger.ts: the fix line moved');
  const code = ledger.replace(FIX_LINE, '').split('\n');
  if (!code[13].startsWith('export function getSummary') || code[27] !== '}')
    throw new Error('ledger.ts: getSummary is no longer lines 14-28');
  if (code[14].trim() !== 'if (summaryCache) return summaryCache;')
    throw new Error('ledger.ts: line 15 is no longer the early return');

  const shots = meta.screenshots;
  if (shots['0-start'].text !== shots['1-bug'].text)
    throw new Error('capture: Outstanding moved with the bug');
  if (shots['2-fixed'].text === shots['2-reloaded'].text)
    throw new Error('capture: Outstanding did not move after the fix');
  const KEYS = ['0-start', '1-bug', '2-reloaded', '2-fixed'];
  for (const k of KEYS) copyFileSync(real(shots[k].file), join(pub, `real/${shots[k].file}`));

  // the agent without Lightpath: its real tool calls on examples/invoices
  const reads = body('agent-reads.txt').map((l) => {
    const m = /^(List Directory|Grep Search|Read File) {2}(.+)$/.exec(l);
    return m ? { tool: m[1], arg: m[2] } : { text: l };
  });
  if (reads.filter((r) => r.tool === 'Read File').length < 2)
    throw new Error('agent-reads.txt: fewer than 2 reads');
  // init: the README's install line and the real output
  const init = body('init.txt');
  const readme = readFileSync(join(repo, 'README.md'), 'utf8');
  const cmd = init[0].replace(/^\$ /, '');
  if (!readme.includes(cmd)) throw new Error(`README.md no longer has the install line ${cmd}`);
  const dev = read('dev.txt').map((l) => l.trim());
  const watching = line(
    dev,
    /^lightpath watching http:\/\/localhost:\d+\. Click anything in the browser window\.$/,
    'dev.txt',
  );
  const apiLine = line(dev, /^invoices api listening on port \d+$/, 'dev.txt');

  const story = {
    lockup: lockup(),
    app: {
      scale: shots['0-start'].scale ?? 1,
      shots: Object.fromEntries(KEYS.map((k) => [k, `real/${shots[k].file}`])),
      kestrelButton: shots['0-start'].at.kestrelButton,
      oaklineButton: shots['2-reloaded'].at.oaklineButton,
      outstanding: shots['1-bug'].at.outstanding,
      before: shots['1-bug'].text,
      after: shots['2-fixed'].text,
    },
    call1: ['run_action', '  target: button "Mark as paid"', '  within: "Kestrel Labs"'],
    call2: [
      'run_action',
      '  target: button "Mark as paid"',
      '  within: "Oakline Coffee"',
      '  compareTo: "last"',
    ],
    getSummary,
    notRun: getSummary.replace(/^getSummary 14-28 ×1 /, ''),
    nowRuns,
    code: code.slice(13, 28).map((l, i) => ({ n: i + 14, l })),
    // the demo's fix: the one line markPaid gains, where it is in the fixed file
    fix: {
      n: ledger.split('\n').indexOf(FIX_LINE.trimEnd()) + 1,
      l: FIX_LINE.trimEnd().replace(/ \/\/.*$/, ''),
    },
    reads,
    init: { cmd, out: init.slice(1).filter((l) => !/^(npx|ready) /.test(l)) },
    dev: [apiLine, watching],
    // Dramatized: no real run on file has an agent asking for a click in these words (README.md).
    ask: 'Can you click Mark as paid and tell me what you see?',
    prompt: "Mark as paid works, but Outstanding doesn't change.",
  };
  writeFileSync(join(here, 'src/story.json'), `${JSON.stringify(story, null, 2)}\n`);
  return story;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = prepare();
  console.log(
    `story.json: ${s.reads.length} agent lines, ${s.code.length} ledger lines, init ${s.init.out.length} lines`,
  );
}
