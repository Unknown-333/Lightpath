import express from 'express';
import { exportProgress, startExport } from './routes/exports.ts';
import { listInvoices, payInvoice } from './routes/invoices.ts';

const app = express();
app.use(express.json());

app.get('/api/invoices', listInvoices);
app.post('/api/invoices/:id/pay', payInvoice);
// The export job for docs/follow-requests.md (D-164), off by default.
if (process.env.VITE_EXAMPLE_JOBS === '1') {
  app.post('/api/exports', startExport);
  app.get('/api/exports/:id/progress', exportProgress);
}

const port = 3002;
app.listen(port, '127.0.0.1', () => {
  // No URL here on purpose: `lightpath dev` opens the first local URL it sees, which should be Vite's.
  console.log(`invoices api listening on port ${port}`);
});
