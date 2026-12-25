// Express API, run directly with Node's type stripping: node express/server.ts
import express from 'express';
import { checkout, type OrderLine } from '../shared/checkout.ts';

interface OrderBody {
  lines?: OrderLine[];
  coupon?: string;
}

const app = express();
app.use(express.json());

app.post('/api/orders', (req, res) => {
  const body: OrderBody = req.body ?? {};
  const result = checkout(body.lines, body.coupon);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json(result.quote);
});

app.listen(3001, '127.0.0.1', () => {
  console.log('express api listening on port 3001');
});
