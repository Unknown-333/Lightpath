'use strict';
// Loaded with --require into every Node process `next dev` starts, by scripts/accuracy/next-v8.mjs only.
// When the file named by LP_V8_TRIGGER changes, this process writes its coverage now (v8.takeCoverage,
// which also resets the counters) and writes `<trigger>.<pid>` with the trigger's text. A file, not an
// HTTP route, so processes that serve no HTTP (workers) take part too. Needs NODE_V8_COVERAGE.
const fs = require('node:fs');
const v8 = require('node:v8');

const trigger = process.env.LP_V8_TRIGGER;
if (trigger && process.env.NODE_V8_COVERAGE) {
  let last = '';
  const read = () => {
    try {
      return fs.readFileSync(trigger, 'utf8');
    } catch {
      return '';
    }
  };
  last = read();
  setInterval(() => {
    const now = read();
    if (now === last) return;
    last = now;
    v8.takeCoverage();
    try {
      fs.writeFileSync(`${trigger}.${process.pid}`, now);
    } catch {}
  }, 25).unref();
}
