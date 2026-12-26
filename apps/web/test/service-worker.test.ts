import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';

const ORIGIN = 'https://app.test';
const BOARD = '700c2c03-c50f-4d00-bcc9-d489d6331e4b';
const ANY = '00000000-0000-4000-8000-000000000000';
const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

type Handler = (event: Record<string, unknown>) => void;

/** The worker with a fake network, cache and one build of the app on the server. */
function createBrowser() {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, Response>>();
  const requests: { path: string; credentials?: string }[] = [];
  const net = { offline: false, silent: false, build: 'one', broken: '', noCache: false };

  const pathOf = (request: string | { url: string }) =>
    new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname;

  async function fetchFake(request: string | { url: string }, init?: { credentials?: string }) {
    const path = pathOf(request);
    requests.push({ path, credentials: init?.credentials });
    if (net.offline) throw new TypeError('Failed to fetch');
    if (net.silent) return new Promise<Response>(() => undefined);
    if (net.broken && path.includes(net.broken)) return new Response('', { status: 404 });
    if (path.endsWith('.css')) return new Response(`@font-face{src:url(../media/font.woff2)}`);
    if (path.startsWith('/_next/')) return new Response(`file ${path}`);
    return new Response(
      `<link href="/_next/static/chunks/${net.build}.css"><script src="/_next/static/chunks/${net.build}.js"></script>${path}`,
    );
  }

  const caches = {
    async open(name: string) {
      if (net.noCache) throw new Error('UnknownError');
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        match: async (request: string | { url: string }) => store.get(pathOf(request))?.clone(),
        put: async (request: string | { url: string }, response: Response) =>
          void store.set(pathOf(request), response),
        delete: async (request: { url: string }) => store.delete(pathOf(request)),
        keys: async () => [...store.keys()].map((path) => ({ url: ORIGIN + path })),
      };
    },
    keys: async () => {
      if (net.noCache) throw new Error('UnknownError');
      return [...stores.keys()];
    },
    delete: async (name: string) => stores.delete(name),
  };

  runInNewContext(code, {
    self: {
      addEventListener: (name: string, handler: Handler) => (handlers[name] = handler),
      skipWaiting: () => undefined,
      clients: { claim: async () => undefined },
      location: { origin: ORIGIN },
    },
    caches,
    fetch: fetchFake,
    URL,
    Headers,
    Response,
    // No answer within four seconds, without the wait.
    setTimeout: (done: (value: unknown) => void, _ms: number, value: unknown) =>
      setTimeout(done, 20, value),
  });

  async function send(name: string, values: Record<string, unknown> = {}) {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    handlers[name]!({
      ...values,
      waitUntil: (task: Promise<unknown>) => void waits.push(task),
      respondWith: (response: Promise<Response>) => (answer = response),
    });
    const response = await answer?.catch(() => 'network error' as const);
    await Promise.all(waits);
    return response;
  }
  const get = (path: string, mode = 'navigate', method = 'GET') =>
    send('fetch', { request: { url: new URL(path, ORIGIN).href, mode, method } });
  const text = async (path: string, mode?: string) => {
    const response = await get(path, mode);
    return response instanceof Response ? response.text() : response;
  };
  const kept = () => [...stores.values()].flatMap((store) => [...store.keys()]).sort();
  return { net, requests, send, get, text, kept, stores };
}

describe('service worker', () => {
  let browser: ReturnType<typeof createBrowser>;
  beforeEach(async () => {
    browser = createBrowser();
    await browser.send('install');
    await browser.send('activate');
  });

  it('opens the home and any board without a connection', async () => {
    browser.net.offline = true;
    expect(await browser.text('/?board=1')).toMatch(/one\.js.*\/$/);
    expect(await browser.text(`/b/${BOARD}?area=2`)).toContain(`/b/${BOARD}`);
    expect(await browser.text('/_next/static/chunks/one.js', 'cors')).toContain('one.js');
  });

  it('is as if it were not there when the cache is broken', async () => {
    browser.net.noCache = true;
    await browser.send('activate');
    await browser.send('message', { data: { type: 'keep', files: ['/_next/static/a.js'] } });
    expect(await browser.text('/_next/static/chunks/one.js', 'cors')).toContain('one.js');
    expect(await browser.text('/')).toContain('one.js');
    browser.net.offline = true;
    expect(await browser.text('/')).toBe('network error');
  });

  it('asks for the shell without cookies', () => {
    expect(browser.requests.length).toBeGreaterThan(0);
    expect(browser.requests.every((item) => item.credentials === 'omit')).toBe(true);
  });

  it('uses the saved shell when nothing answers', async () => {
    browser.net.silent = true;
    expect(await browser.text('/')).toContain('one.js');
  });

  it('shows a new deploy at once and then keeps that one only', async () => {
    browser.net.build = 'two';
    expect(await browser.text('/')).toContain('two.js');
    browser.net.offline = true;
    expect(await browser.text(`/b/${BOARD}`)).toContain('two.js');
    expect(browser.kept().filter((path) => path.includes('one'))).toEqual([]);
  });

  it('keeps the complete old shell when a new one cannot be fetched whole', async () => {
    browser.net.build = 'two';
    browser.net.broken = 'two.js';
    await browser.get('/');
    browser.net.offline = true;
    expect(await browser.text('/')).toContain('one.js');
    expect(await browser.text('/_next/static/chunks/one.js', 'cors')).toContain('one.js');
  });

  it('leaves everything else to the browser and keeps none of it', async () => {
    const before = browser.kept();
    for (const path of ['/settings', '/login', '/auth/confirm?code=x', '/b/not-an-id']) {
      expect(await browser.get(path)).toBeUndefined();
    }
    expect(await browser.get('/?_rsc=1', 'cors')).toBeUndefined();
    expect(await browser.get('https://db.test/rest/v1/boards', 'cors')).toBeUndefined();
    expect(await browser.get('/', 'navigate', 'POST')).toBeUndefined();
    await browser.get(`/b/${BOARD}`);
    expect(browser.kept()).toEqual(before);
    expect(before).toContain(`/b/${ANY}`);
  });

  it('keeps fonts that were used, as long as a style sheet names them', async () => {
    await browser.send('message', {
      data: {
        type: 'keep',
        files: [
          `${ORIGIN}/_next/static/media/font.woff2`,
          `${ORIGIN}/_next/static/media/gone.woff2`,
          `${ORIGIN}/settings`,
          'https://db.test/_next/static/x.js',
        ],
      },
    });
    expect(browser.kept()).toContain('/_next/static/media/font.woff2');
    expect(browser.kept()).not.toContain('/settings');
    await browser.get('/');
    expect(browser.kept()).toContain('/_next/static/media/font.woff2');
    expect(browser.kept()).not.toContain('/_next/static/media/gone.woff2');
  });

  it('removes shells of an older worker, but no other cache', async () => {
    browser.stores.set('blueprint-shell-v0', new Map());
    browser.stores.set('something-else', new Map());
    await browser.send('activate');
    expect([...browser.stores.keys()]).toEqual(['blueprint-shell-v1', 'something-else']);
  });
});
