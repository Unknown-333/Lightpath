// App Router route handler: GET /api/summary, used by the "Refresh totals" button.
import { invoices } from '../../../lib/data';
import { getSummary } from '../../../lib/ledger';

export const dynamic = 'force-dynamic';

export async function GET() {
  const open = invoices.filter((inv) => inv.status === 'open' || inv.status === 'overdue').length;
  return Response.json({ summary: getSummary(), open });
}
