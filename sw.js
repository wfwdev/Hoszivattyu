// Service worker: az app váza a telefonon tárolódik, így azonnal indul és offline is megnyílik.
// Az adatokat a Firestore saját offline gyorsítótára kezeli.
// Új verzió kiadásakor növeld a VERSION értékét – a következő indításkor frissül.
const VERSION = 'v8';
const SHELL = `shell-${VERSION}`;
const LIBS = 'libs'; // a Firebase SDK verziózott URL-ről jön, nem kell verziózni

const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/config.js', 'js/util.js', 'js/calc.js', 'js/state.js', 'js/seed.js', 'js/weather.js',
  'js/store-firebase.js', 'js/store-demo.js',
  'js/views/common.js', 'js/views/login.js', 'js/views/week.js', 'js/views/day.js', 'js/views/settings.js', 'js/views/change.js', 'js/views/dash.js', 'js/views/home.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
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

  // Saját fájlok: azonnal a gyorsítótárból, közben a háttérben frissítjük
  e.respondWith(caches.open(SHELL).then(async c => {
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const cached = await c.match(key, { ignoreSearch: true });
    const fresh = fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
    return cached || (await fresh) || new Response('Offline', { status: 503 });
  }));
});
