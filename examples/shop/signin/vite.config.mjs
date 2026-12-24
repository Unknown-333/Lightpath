// The shop behind a sign-in page, for scripts/e2e-signin.mjs (D-163): `node signin/dev.mjs` uses
// this config; `node dev.mjs` doesn't, so the shop itself is unchanged. A demo gate, not real
// auth: the account below is a test account, and the cookie only says "signed in".
// SHOP_SIGNIN_WEB_PORT and SHOP_SIGNIN_API_PORT move the ports (defaults 5173 and 3001).
import { defineConfig, mergeConfig } from 'vite';
import shop from '../vite.config.ts';

const ACCOUNT = { email: 'test@example.com', password: 'shop-test-password' };
const COOKIE = 'shop_session=signed-in';
const webPort = Number(process.env.SHOP_SIGNIN_WEB_PORT) || 5173;
const apiPort = Number(process.env.SHOP_SIGNIN_API_PORT) || 3001;

const page = (failed) => `<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>Sign in - Lightpath demo shop</title></head>
  <body>
    <main>
      <h1>Sign in to the demo shop</h1>
      ${failed ? '<p role="alert">Wrong email or password.</p>' : ''}
      <form method="post" action="/login">
        <label>Email <input type="email" name="email" autocomplete="username" /></label>
        <label>Password <input type="password" name="password" autocomplete="current-password" /></label>
        <button type="submit">Sign in</button>
      </form>
      <a href="/login">Forgot your password?</a>
    </main>
  </body>
</html>`;

function signInGate() {
  return {
    name: 'shop-sign-in-gate',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        const signedIn = (req.headers.cookie ?? '').split(/;\s*/).includes(COOKIE);
        const go = (to, cookie) => {
          res.statusCode = 303;
          res.setHeader('Location', to);
          // Max-Age: a cookie that lasts only the session isn't kept by a restarted browser.
          if (cookie) res.setHeader('Set-Cookie', `${COOKIE}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);
          res.end();
        };
        if (path === '/login' && req.method === 'POST') {
          let body = '';
          req.on('data', (c) => {
            body += c;
          });
          req.on('end', () => {
            const form = new URLSearchParams(body);
            const ok = form.get('email') === ACCOUNT.email && form.get('password') === ACCOUNT.password;
            go(ok ? '/' : '/login?failed=1', ok);
          });
          return;
        }
        if (path === '/login') {
          if (signedIn) return go('/');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end(page(req.url?.includes('failed=1')));
        }
        if (!signedIn && (path === '/' || path === '/index.html')) return go('/login');
        next();
      });
    },
  };
}

export default mergeConfig(
  shop,
  defineConfig({
    plugins: [signInGate()],
    server: { port: webPort, proxy: { '/api': `http://127.0.0.1:${apiPort}` } },
  }),
);
