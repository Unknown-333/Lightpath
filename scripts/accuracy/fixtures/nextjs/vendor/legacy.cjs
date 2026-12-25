'use strict';
// A prebuilt file whose source map is missing (like tsc output with its .map deleted). Lightpath can't
// map it back, so the answer must name it [unmapped source] and show no lines for it.
exports.legacyTotal = function legacyTotal(xs) {
  let t = 0;
  for (const x of xs) t += x;
  return t;
};
//# sourceMappingURL=legacy.cjs.map
