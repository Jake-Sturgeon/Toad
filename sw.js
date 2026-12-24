/* Toad in the hole, offline.
   Opens from the saved copy straight away, then fetches a fresh one in the background,
   so an updated index.html shows up the second time the app is opened. */
const CACHE = 'toad-v1';
const PAGE = new URL('./', self.location).href;
const FILES = ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'].map(f => new URL(f, self.location).href);
const FONTS = 'https://fonts.googleapis.com/css2?family=Cabin:wght@500;700&family=Caveat+Brush&family=Londrina+Solid:wght@400;900&display=swap';
const isFont = u => u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

async function save(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  // rebuilt so that a host's redirect is not stored: Safari refuses redirected pages
  const copy = new Response(await r.blob(), { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } });
  await (await caches.open(CACHE)).put(url, copy);
}

async function saveFonts() {
  const c = await caches.open(CACHE);
  const r = await fetch(FONTS);
  if (!r.ok) throw new Error('fonts');
  const files = [...(await r.clone().text()).matchAll(/url\(["']?(https:[^"')]+)/g)].map(m => m[1]);
  await Promise.all([...new Set(files)].map(async u => {
    if (await c.match(u, { ignoreVary: true })) return;
    const f = await fetch(u);
    if (f.ok) await c.put(u, f);
  }));
  await c.put(FONTS, r);
}

self.addEventListener('install', e => e.waitUntil((async () => {
  await Promise.all([PAGE, ...FILES].map(save));
  await saveFonts().catch(() => {}); // the game still works in the phone's own fonts
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('toad-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET') return;
  const page = q.mode === 'navigate' && [PAGE, PAGE + 'index.html'].includes(u.origin + u.pathname);
  if (page) {
    const fresh = save(PAGE).catch(() => {});
    e.waitUntil(fresh);
    e.respondWith((async () => (await caches.match(PAGE)) || fetch(q))());
  } else if (isFont(u)) {
    e.respondWith((async () => {
      const hit = await caches.match(q.url, { ignoreVary: true });
      if (hit) return hit;
      if (q.url === FONTS) e.waitUntil(saveFonts().catch(() => {}));
      return fetch(q).catch(() => Response.error());
    })());
  } else if (FILES.includes(u.href)) {
    e.respondWith((async () => (await caches.match(u.href)) || fetch(q))());
  }
});
