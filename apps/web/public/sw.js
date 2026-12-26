/* global self, caches, fetch, URL, Headers, Response, setTimeout */
/*
 * Opens the home and the boards without a connection (issue #9).
 *
 * - Pages come from the network first, so a new deploy is used at once. The
 *   saved shell is only for no connection, or no answer within a few seconds.
 * - The shell is fetched without cookies: it is the same empty page for
 *   everyone. Nothing personal is ever stored here; plans are in IndexedDB.
 * - Kept: that shell and /_next/static files, whose names change with their
 *   content. Never touched: other pages, page data (RSC), Supabase, any login.
 *
 * To switch it off, deploy a sw.js that deletes the caches and calls
 * `registration.unregister()`.
 */
const PREFIX = 'blueprint-shell-';
const CACHE = `${PREFIX}v1`;
/** Stands for any board; replaced by the board's id, which is as long. */
const ANY_BOARD = '00000000-0000-4000-8000-000000000000';
const SHELLS = ['/', `/b/${ANY_BOARD}`];
const BOARD_PATH = /^\/b\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const FILE = /static\/[\w./~%()[\]-]+?\.(?:js|css|woff2?)/g;
const STATIC = '/_next/static/';
const NO_ANSWER_MS = 4000;
/** `ignoreVary`: the page varies on headers that only its data requests have. */
const MATCH = { ignoreSearch: true, ignoreVary: true };

const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);

async function keep(cache, url) {
  if (await cache.match(url, MATCH)) return;
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  await cache.put(url, response);
}

/**
 * Fetches the shell and every file it names, then puts it in place: a shell
 * is never kept without its files. Files no shell names any more are dropped.
 */
async function refresh() {
  const cache = await caches.open(CACHE);
  const pages = await Promise.all(
    SHELLS.map(async (path) => {
      const response = await fetch(path, { credentials: 'omit', cache: 'no-store' });
      if (!response.ok || response.redirected) throw new Error(`${response.status} ${path}`);
      return { path, response, html: await response.clone().text() };
    }),
  );
  const files = new Set(pages.flatMap(({ html }) => html.match(FILE) ?? []));
  await Promise.all([...files].map((file) => keep(cache, `/_next/${file}`)));
  await Promise.all(pages.map(({ path, response }) => cache.put(path, response)));

  const named = new Set([...files].map(nameOf));
  for (const file of files) {
    if (!file.endsWith('.css')) continue;
    // Style sheets name the fonts, which are kept as they are used.
    const css = await (await cache.match(`/_next/${file}`, MATCH)).text();
    for (const [font] of css.matchAll(/[\w.~-]+\.woff2?/g)) named.add(font);
  }
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith(STATIC) && !named.has(nameOf(pathname))) await cache.delete(request);
  }
}

let refreshing = null;
function refreshOnce() {
  refreshing ??= refresh()
    // Mid-deploy or cut off: the shell from before stays, and the next page tries again.
    .catch(() => undefined)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** The cache is a help, never a condition: broken, it counts as empty. */
const orNothing = (task) => task.catch(() => undefined);

async function savedPage(pathname) {
  const cache = await caches.open(CACHE);
  const board = BOARD_PATH.exec(pathname)?.[1];
  const saved = await cache.match(board ? SHELLS[1] : SHELLS[0], MATCH);
  if (!saved || !board) return saved;
  const headers = new Headers(saved.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  return new Response((await saved.text()).replaceAll(ANY_BOARD, board), { headers });
}

async function openPage(event, pathname) {
  const network = fetch(event.request);
  network.catch(() => undefined);
  const noAnswer = new Promise((resolve) => setTimeout(resolve, NO_ANSWER_MS, null));
  try {
    const answer = await Promise.race([network, noAnswer]);
    if (!answer) return (await orNothing(savedPage(pathname))) ?? (await network);
    event.waitUntil(refreshOnce());
    return answer;
  } catch (error) {
    const saved = await orNothing(savedPage(pathname));
    if (saved) return saved;
    throw error;
  }
}

async function openFile(event) {
  const saved = await orNothing(
    (async () => (await caches.open(CACHE)).match(event.request, MATCH))(),
  );
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(orNothing((async () => (await caches.open(CACHE)).put(event.request, copy))()));
  }
  return response;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(refreshOnce());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await orNothing(
        (async () => {
          for (const name of await caches.keys()) {
            if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
          }
        })(),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'keep' || !Array.isArray(event.data.files)) return;
  const files = event.data.files
    .map((file) => new URL(file, self.location.origin))
    .filter((url) => url.origin === self.location.origin && url.pathname.startsWith(STATIC));
  event.waitUntil(
    orNothing(
      (async () => {
        const cache = await caches.open(CACHE);
        await Promise.allSettled(files.map((url) => keep(cache, url.pathname)));
      })(),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.pathname === '/' || BOARD_PATH.test(url.pathname)) {
      event.respondWith(openPage(event, url.pathname));
    }
    return;
  }
  if (url.pathname.startsWith(STATIC)) event.respondWith(openFile(event));
});
