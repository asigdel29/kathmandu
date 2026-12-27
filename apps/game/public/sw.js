// The cache of what never changes under its name: the game's code (`/assets/<name>-<hash>.js`), the tiles (`/tiles/<id>/<64-hex inputs hash>/...`)
// the paper heroes (`/heroes/<slug>/<64-hex>/...`) and the valley overview (`/overview/<16-hex>/...`). A file like that is the same bytes forever, so it is read from the cache before the network:
// a repeat visit takes the whole start set from here. The manifest, the page and the API are never cached: they always go to the network.
const CACHE = 'ktm-immutable-v1';
const IMMUTABLE = /\/(?:assets\/[^/]+-[\w-]{6,}\.(?:js|css)|tiles\/x\d+_y\d+\/[0-9a-f]{64}\/.+|heroes\/[^/]+\/[0-9a-f]{64}\/.+|overview\/[0-9a-f]{16}\/.+)$/;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('ktm-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

/** Says if an answer is a web page. No file of the cache is one: a host can answer so for a file that it does not have. */
function isPage(res) {
  return (res.headers.get('content-type') ?? '').startsWith('text/html');
}

async function cacheFirst(event) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(event.request.url, { ignoreVary: true });
  if (hit && !isPage(hit)) return hit;
  let res = await fetch(event.request);
  // the browser's own cache can hold the page too; a 404 is a true answer, and is not asked for again
  if (res.status === 200 && isPage(res)) res = await fetch(event.request, { cache: 'reload' });
  if (res.status === 200 && !isPage(res)) event.waitUntil(cache.put(event.request.url, res.clone()).catch(() => undefined));
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (!IMMUTABLE.test(new URL(req.url).pathname)) return;
  event.respondWith(cacheFirst(event));
});

// The files the page fetched before this worker took charge of it (the first visit's first moments): asked for again, from the browser's own cache, and kept.
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'keep' || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const url of data.urls) {
      if (typeof url !== 'string' || !IMMUTABLE.test(new URL(url, self.location.href).pathname)) continue;
      if (await cache.match(url, { ignoreVary: true })) continue;
      try {
        const res = await fetch(url, { cache: 'force-cache', mode: 'cors' });
        if (res.status === 200 && !isPage(res)) await cache.put(url, res);
      } catch { /* a file that did not come is fetched by the next visit */ }
    }
    // told to the pages: the cache holds the start set now (a measure of a repeat visit waits for this)
    for (const client of await self.clients.matchAll()) client.postMessage({ type: 'kept' });
  })());
});
