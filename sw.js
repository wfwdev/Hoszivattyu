// Service worker: az app váza a telefonon tárolódik, így azonnal indul és offline is megnyílik.
// Az adatokat a Firestore saját offline gyorsítótára kezeli.
// MINDEN kiadásnál: növeld a VERSION értékét, és írd át a NOTES listát. Ettől jelenik meg az appban a „Frissítés” sáv.
const VERSION = 'v9';
const NOTES = [
  'Napi ismétlődő termosztát-program',
  'Az app szól, ha új verzió érhető el, és egy koppintással frissül',
];
const SHELL = `shell-${VERSION}`;
const LIBS = 'libs'; // a Firebase SDK verziózott URL-ről jön, nem kell verziózni

const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/update.js', 'js/config.js', 'js/util.js', 'js/calc.js', 'js/state.js', 'js/seed.js', 'js/weather.js',
  'js/store-firebase.js', 'js/store-demo.js',
  'js/views/common.js', 'js/views/login.js', 'js/views/week.js', 'js/views/day.js', 'js/views/settings.js', 'js/views/change.js', 'js/views/dash.js', 'js/views/home.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    // 'reload': a böngésző HTTP-gyorsítótárát megkerüli, hogy biztosan az új fájlok kerüljenek el
    await (await caches.open(SHELL)).addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
    // A v8 és korábbi app még nem ismeri a Frissítés sávot, onnan magától váltunk
    if ((await caches.keys()).some(k => /^shell-v[1-8]$/.test(k))) await self.skipWaiting();
  })());
});

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (e.data?.type === 'INFO') e.ports[0]?.postMessage({ version: VERSION, notes: NOTES });
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== LIBS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Firebase SDK és Chart.js: gyorsítótárból (az URL tartalmazza a verziót)
  if ((url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) ||
      (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/chart.js@'))) {
    e.respondWith(caches.open(LIBS).then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  if (url.origin !== location.origin) return; // Firestore, Open-Meteo: mindig hálózat

  // Saját fájlok: mindig az adott verzió eltárolt fájljai (nem keverednek a verziók); új verzió csak frissítéssel jön
  e.respondWith(caches.open(SHELL).then(async c => {
    const key = req.mode === 'navigate' ? 'index.html' : req;
    return (await c.match(key, { ignoreSearch: true })) || fetch(req).catch(() => new Response('Offline', { status: 503 }));
  }));
});
