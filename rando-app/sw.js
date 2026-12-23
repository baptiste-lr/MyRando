const APP_CACHE = 'rando-app-v33';
// Les autres caches (cartes, relief, sentiers, météo) sont gérés par la page : voir offline.js,
// app.js et view3d.js. Ils doivent seulement être conservés à l'activation.
const PAGE_CACHES = ['rando-tiles-v1', 'rando-tiles-auto-v1', 'rando-dem-v1', 'rando-data-v1', 'rando-weather-v1'];

const APP_SHELL = [
  './',
  'index.html',
  'style.css',
  'offline.js',
  'app.js',
  'explore.js',
  'weather.js',
  'sorties.js',
  'itineraires.js',
  'bera.js',
  'poi.js',
  'view3d.js',
  'manifest.json',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'lib/leaflet.js',
  'lib/leaflet-rotate.js',
  'lib/leaflet.css',
  'lib/chart.umd.js',
  'lib/maplibre-gl.js',
  'lib/maplibre-gl.css',
  'lib/images/layers.png',
  'lib/images/layers-2x.png',
  'lib/images/marker-icon.png',
  'lib/images/marker-icon-2x.png',
  'lib/images/marker-shadow.png'
];

self.addEventListener('install', (event) => {
  // Installation tolérante : un fichier manquant ne bloque plus la mise à jour du service worker.
  // cache:'reload' contourne le cache HTTP pour récupérer les vraies dernières versions.
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) =>
      Promise.allSettled(APP_SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' }))))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((n) => n !== APP_CACHE && !PAGE_CACHES.includes(n))
          .map((n) => caches.delete(n))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Appli Android (https://localhost) : les fichiers sont déjà dans l'APK, pas de cache
  if (url.origin === self.location.origin && self.location.origin !== 'https://localhost') {
    event.respondWith(handleAppFile(req));
  }
  // Autres requêtes : on laisse le navigateur faire
});

/* ---------- Fichiers de l'appli : réseau d'abord (version à jour dès le 1er lancement),
   cache en secours si hors-ligne ou si le réseau ne répond pas vite (montagne, 1 barre) ---------- */

const APP_NETWORK_TIMEOUT = 3000;   // au-delà, on sert le cache pour ne pas bloquer le démarrage

async function handleAppFile(req) {
  const cache = await caches.open(APP_CACHE);
  // 'no-cache' : le navigateur revalide auprès du serveur (ETag) au lieu de resservir son cache HTTP
  const network = fetch(req, { cache: 'no-cache' })
    .then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res && res.ok ? res : null;
    })
    .catch(() => null);

  const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), APP_NETWORK_TIMEOUT));
  const first = await Promise.race([network, timeout]);
  if (first && first !== 'timeout') return first;

  // Réseau lent ou absent : le cache, sinon on attend quand même le réseau
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  const res = await network;
  if (res) return res;

  // Hors-ligne et fichier inconnu : pour une navigation, on renvoie la page d'accueil
  if (req.mode === 'navigate') {
    const home = await cache.match('index.html');
    if (home) return home;
  }
  return new Response('', { status: 504, statusText: 'Hors-ligne' });
}
