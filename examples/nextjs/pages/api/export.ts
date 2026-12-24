// Pages Router API route: GET /api/export, used by the "Export CSV" button.
import type { NextApiRequest, NextApiResponse } from 'next';
import { invoices } from '../../lib/data';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Use GET.' });
    return;
  }
  const rows = invoices.map((inv) => [inv.id, inv.client, inv.status, (inv.amountCents / 100).toFixed(2)]);
  const csv = [['id', 'client', 'status', 'amount'], ...rows].map((r) => r.join(',')).join('\n');
  res.status(200).json({ rows: rows.length, csv });
}
