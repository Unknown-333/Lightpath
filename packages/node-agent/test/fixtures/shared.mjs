// D-167 fixture: each /arm/* request schedules background work that fires 150 ms later,
// while the next request (/slow, 600 ms of its own timers) is the only one in flight.
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import { background, ownWork, spin, tick } from './shared-work.mjs';

let interval;
let worker;
let spinning = false;

const server = http.createServer(async (req, res) => {
  switch (req.url) {
    case '/arm/timeout':
      setTimeout(background, 150);
      break;
    case '/arm/promise':
      new Promise((resolve) => setTimeout(resolve, 150)).then(background);
      break;
    case '/arm/sleep':
      sleep(150).then(background);
      break;
    case '/arm/immediates':
      spinning = true;
      setImmediate(function again() {
        spin();
        if (spinning) setImmediate(again);
      });
      break;
    case '/stop-immediates':
      spinning = false;
      break;
    case '/arm/interval':
      interval = setInterval(tick, 15);
      break;
    case '/arm/worker':
      // Its own isolate: its timers never run on this thread. Only its messages arrive here.
      worker = new Worker("setInterval(() => require('node:worker_threads').parentPort.postMessage(1), 5)", {
        eval: true,
        execArgv: [],
      });
      worker.on('message', background);
      await new Promise((resolve) => worker.once('online', resolve));
      break;
    case '/stop-worker':
      await worker?.terminate();
      break;
    case '/stop':
      clearInterval(interval);
      await worker?.terminate();
      res.end('bye');
      server.close();
      return;
    default:
      await ownWork(600);
  }
  res.end('ok');
});

server.listen(0, '127.0.0.1', () => {
  process.stdout.write(`ready ${server.address().port}\n`);
});
