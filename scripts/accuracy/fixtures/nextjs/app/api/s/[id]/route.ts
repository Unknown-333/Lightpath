// GET /api/s/<scenario> runs one scenario of ../../../../lib/branches.ts with fixed arguments.
import { grade, parseAge, sumTo, totals } from '../../../../lib/branches';

export const dynamic = 'force-dynamic';

const scenarios: Record<string, () => unknown> = {
  'next-else-if': () => grade('b'),
  'next-early-return': () => totals([4], [1, 2]),
  'next-loop': () => sumTo(3),
  'next-try-catch-finally': () => parseAge(''),
};

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = scenarios[id];
  if (!run) return Response.json({ error: 'no such scenario' }, { status: 404 });
  return Response.json(run());
}
