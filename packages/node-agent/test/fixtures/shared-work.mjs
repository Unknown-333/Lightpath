export function background() {
  return 'background ran';
}

export function tick() {
  return 'tick';
}

export function spin() {
  return 'spin';
}

/** The request's own async work: none of it may count as other work (D-167). */
export async function ownWork(ms) {
  process.nextTick(() => {});
  await new Promise((resolve) => setImmediate(resolve));
  setTimeout(() => {}, 1);
  await new Promise((resolve) => setTimeout(resolve, ms));
}
