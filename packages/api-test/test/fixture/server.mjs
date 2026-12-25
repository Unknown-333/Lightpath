// A small app for this package's tests, started by startApp with PORT set to a free port.
import http from 'node:http';
import { price } from './service.mjs';

let ticks = 0;
// Made at start-up, so when it fires inside a request it is that request's shared work (D-167).
setInterval(() => {
  ticks += 1;
}, 5);

const server = http.createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (path === '/price') {
    res.end(String(price(2)));
    return;
  }
  if (path === '/slow') {
    await new Promise((r) => setTimeout(r, 80));
    res.end(`slow ${ticks > 0}`);
    return;
  }
  if (path === '/redirect') {
    res.writeHead(302, { location: '/price' }).end();
    return;
  }
  if (path === '/big') {
    res.end('x'.repeat(4_000_000));
    return;
  }
  if (path === '/empty') {
    res.writeHead(204).end();
    return;
  }
  res.writeHead(404).end('not found');
});

server.listen(Number(process.env.PORT), '127.0.0.1', () => {
  console.log(`fixture listening on port ${process.env.PORT}`);
});
