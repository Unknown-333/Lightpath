import { dirname } from 'node:path';
import { type Browser, test as base, chromium, type Page, type TestInfo } from '@playwright/test';
import { type Attachment, note, traceAttachments } from './attachments.js';
import { detect } from './detect.js';
import { TestRecorder } from './record.js';

export { expect } from '@playwright/test';
export { type Attachment, filesOf, traceAttachments } from './attachments.js';
export { type Detected, type DetectInput, detect } from './detect.js';

/** One connection per worker to Lightpath's browser, made on the first traced test. */
let shared: { endpoint: string; browser: Promise<Browser> } | undefined;

async function lightpathBrowser(endpoint: string): Promise<Browser> {
  if (!shared || shared.endpoint !== endpoint)
    shared = { endpoint, browser: chromium.connectOverCDP(endpoint, { timeout: 10_000 }) };
  try {
    const browser = await shared.browser;
    if (browser.isConnected()) return browser;
  } catch (err) {
    shared = undefined;
    throw err;
  }
  shared = undefined; // lightpath dev restarted: connect again
  return lightpathBrowser(endpoint);
}

/**
 * Lightpath's page: the first page of the browser's default context (D-161), the one its
 * collector instruments.
 */
function lightpathPage(browser: Browser): Page | undefined {
  const pages = (browser.contexts()[0]?.pages() ?? []).filter((p) => !p.isClosed());
  return pages.find((p) => /^https?:/.test(p.url())) ?? pages[0];
}

/**
 * A page over CDP has no `baseURL`, so `page.goto('/')` would fail: resolve the URL here while a
 * test runs, and give the page back unchanged after it.
 */
function withBaseURL(page: Page, baseURL: string | undefined): () => void {
  if (!baseURL) return () => {};
  const goto = page.goto;
  page.goto = ((url: string, options?: Parameters<Page['goto']>[1]) =>
    goto.call(page, new URL(url, baseURL).href, options)) as Page['goto'];
  return () => {
    page.goto = goto;
  };
}

async function attach(testInfo: TestInfo, attachments: readonly Attachment[]): Promise<void> {
  for (const a of attachments) await testInfo.attach(a.name, { body: a.body, contentType: a.contentType });
}

/**
 * Playwright Test's `test`, with a `page` that Lightpath traces (D-166). While `lightpath dev` runs
 * the app with `"cdpPort"` set, each test runs on Lightpath's own page, and its report gets the
 * trace of every click and Enter or Space press it made. Without a running `lightpath dev`, `page`
 * is Playwright's own and nothing changes.
 */
export const test = base.extend({
  page: async ({ page, baseURL, browserName }, use, testInfo) => {
    const from = testInfo.config.configFile ? dirname(testInfo.config.configFile) : process.cwd();
    const found = await detect({ from, browserName, parallelIndex: testInfo.parallelIndex });
    if (found.state === 'off') return use(page);
    if (found.state === 'skip') {
      await attach(testInfo, [note(found.reason)]);
      return use(page);
    }
    let traced: Page | undefined;
    let recorder: TestRecorder | undefined;
    try {
      traced = lightpathPage(await lightpathBrowser(found.cdpEndpoint));
      if (traced) recorder = await TestRecorder.start(found.port, found.token);
    } catch (err) {
      const why = String((err as Error)?.message ?? err).split('\n')[0];
      await attach(testInfo, [note(`Not traced by Lightpath: it runs, but couldn't be reached (${why}).`)]);
      return use(page);
    }
    if (!traced || !recorder) {
      await attach(testInfo, [
        note(
          "Not traced by Lightpath: its browser has no page open. Restart lightpath dev, and don't close its page.",
        ),
      ]);
      return use(page);
    }
    const restore = withBaseURL(traced, baseURL);
    try {
      await use(traced);
    } finally {
      restore();
      await attach(testInfo, traceAttachments(await recorder.finish()));
    }
  },
});
