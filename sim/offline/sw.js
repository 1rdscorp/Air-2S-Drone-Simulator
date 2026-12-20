// The service worker of the installed app: it keeps every file of the simulator in the
// browser, so that the app starts and flies without a network. The build fills in the
// two marks below (`src/offline/precache.ts`, `vite.config.ts`).
//
// The page itself is asked of the network first, so a new version shows the first time
// the page is opened with a connection; without one, the kept page is used. Everything
// else comes from what is kept, and from the network only when it is not there.

const VERSION = '__CACHE_VERSION__';
const FILES = ['__CACHE_FILES__'];
const PREFIX = 'air2s-sim-';
const CACHE = PREFIX + VERSION;
/** How long the page waits for the network before it uses what is kept, in milliseconds. */
const PAGE_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const kept = (request) =>
  caches
    .open(CACHE)
    .then((cache) => cache.match(request, { ignoreSearch: true, ignoreVary: true }));

const pageFromNetwork = (request) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('too slow')), PAGE_WAIT_MS);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(
      pageFromNetwork(request).catch(() =>
        kept(request).then((page) => page || kept('./').then((home) => home || Response.error())),
      ),
    );
    return;
  }
  event.respondWith(kept(request).then((file) => file || fetch(request)));
});
