'use strict';

/* =====================================================================
   RÉGLAGES
   ===================================================================== */
const MAX_ACCURACY = 30;       // m : les fixes GPS moins précis sont ignorés pour l'enregistrement
const MIN_STEP = 5;            // m : distance minimale entre deux points enregistrés
const ELE_THRESHOLD = 3;       // m : seuil d'hystérésis pour le calcul du dénivelé
const NAV_WINDOW_BEHIND = 20;  // points : fenêtre de recherche autour du dernier index connu
const NAV_WINDOW_AHEAD = 300;
const APP_VERSION = '2.6.0';
const MAP_MAX_ZOOM = 20;       // zoom maximum de la carte (au-delà du niveau natif d'un fond, les tuiles sont agrandies)
const TILE_CACHE = 'rando-tiles-v1';        // tuiles des zones téléchargées : jamais purgées automatiquement
const BROWSE_CACHE = 'rando-tiles-auto-v1'; // tuiles vues en naviguant : les plus anciennes sont purgées
const MAX_BROWSE_TILES = 2500;
const OFFLINE_MIN_ZOOM = 10;
const OFFLINE_WARN_TILES = 8000;   // au-delà, on demande confirmation
const OFFLINE_MAX_TILES = 40000;   // au-delà, on refuse (plusieurs centaines de Mo)
const LOG_PULL_MS = 5000;          // appli Android : relecture du journal GPS natif pendant l'enregistrement
// SCAN 25 (IGN) : accès restreint. 'ign_scan_ws' est la clé transitoire publiée par l'IGN ;
// pour un usage durable, demande ta propre clé sur geoservices.ign.fr et remplace-la ici.
const IGN_SCAN_KEY = 'ign_scan_ws';

/* =====================================================================
   OUTILS
   ===================================================================== */
const $ = (id) => document.getElementById(id);

const store = {
    get(key, fallback) {
        try {
            const v = localStorage.getItem(key);
            return v === null ? fallback : JSON.parse(v);
        } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage indisponible */ }
    }
};

async function safe(fn, fallback = null) {
    try { return await fn(); } catch (e) { console.warn(e); return fallback; }
}

function toast(msg, ms = 3500) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function haversine(lat1, lng1, lat2, lng2) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

const fmtKm = (m) => (m / 1000).toFixed(2) + ' km';

function fmtDuration(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = String(Math.floor(s / 3600)).padStart(2, '0');
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const sec = String(s % 60).padStart(2, '0');
    return `${h}:${m}:${sec}`;
}

function escapeXml(s) {
    return String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

function setStat(id, text) { $(id).textContent = text; }
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* Icônes SVG (trait simple, couleur héritée du texte) */
const ICONS = {
    map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/>',
    download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    chevronUp: '<path d="m6 15 6-6 6 6"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m12 5 3 7h-6l3-7Z" fill="currentColor"/><path d="m12 19-3-7h6l-3 7Z"/>',
    navigation: '<path d="M12 3 5 20l7-4 7 4-7-17Z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    record: '<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    play: '<path d="M8 5.5v13l10-6.5Z" fill="currentColor"/>',
    locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    upload: '<path d="M12 20V9"/><path d="m7 14 5-5 5 5"/><path d="M5 4h14"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    stats: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18Z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    boot: '<path d="M7 3h5v7l6 2a3 3 0 0 1 2 3v3H4V5a2 2 0 0 1 2-2Z"/><path d="M4 21h16M12 13h2M12 16h3"/>',
    bike: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16 10 8h5l3 8M9 6h3"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
    warn: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/>'
};
/* Remplit les emplacements d'icônes du HTML : <span class="ico-slot" data-icon="nom"> */
function fillIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach((s) => { s.innerHTML = icon(s.dataset.icon); s.removeAttribute('data-icon'); });
}
function icon(name, cls = 'ico') {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* =====================================================================
   APPLI ANDROID OU IPHONE (Capacitor) : null dans un navigateur normal
   PLATFORM et IS_IOS viennent de offline.js
   ===================================================================== */
const NATIVE = PLATFORM === 'web' ? null : window.Capacitor.Plugins;
let gpsQueue = Promise.resolve();   // démarrages et arrêts du GPS natif, dans l'ordre

/* GPS natif : continue écran éteint, avec une notification (Android) ou l'indicateur de position (iPhone).
   IMPORTANT : quand l'écran est verrouillé, le téléphone met la partie web de l'appli en pause et
   les positions envoyées au JavaScript se perdent. Avec "locationLog", le module natif écrit
   CHAQUE position dans un fichier, même quand l'appli web dort : l'enregistrement relit ce
   journal (voir pullNativeLog) au lieu de dépendre des positions reçues en direct. */
function startNativeGps(retry = true) {
    gpsQueue = gpsQueue.then(() => NATIVE.BackgroundGeolocation.start({
        backgroundTitle: 'MyRando',
        backgroundMessage: 'Suivi GPS en cours',
        requestPermissions: true,
        stale: false,
        distanceFilter: 0,
        locationLog: true,
        locationLogMaxEntries: 60000
    }, (loc, err) => {
        if (watchId === null) return;
        /* iPhone : si iOS a rechargé la page pour libérer de la mémoire, le GPS natif tourne encore
           mais ne parle plus à cette page. On le relance ; son journal garde les points d'avant. */
        if (err && err.code === 'ALREADY_STARTED' && retry) { stopNativeGps(); startNativeGps(false); return; }
        if (err) { onGpsError({ code: err.code === 'NOT_AUTHORIZED' ? 1 : 2, message: err.message }); return; }
        if (!loc) return;
        onPosition({
            coords: { latitude: loc.latitude, longitude: loc.longitude, accuracy: loc.accuracy,
                altitude: loc.altitude, speed: loc.speed, heading: loc.bearing },
            timestamp: loc.time || Date.now()
        });
    })).catch((e) => onGpsError({ code: e && e.code === 'NOT_AUTHORIZED' ? 1 : 2, message: String(e) }));
}

const hasNativeLog = () => !!(NATIVE && NATIVE.BackgroundGeolocation && NATIVE.BackgroundGeolocation.getLocationLog);

function stopNativeGps() {
    gpsQueue = gpsQueue.then(() => NATIVE.BackgroundGeolocation.stop()).catch((e) => console.warn(e));
}

/* =====================================================================
   STOCKAGE LOCAL (IndexedDB) : trace chargée, enregistrement en cours, historique
   ===================================================================== */
const db = (() => {
    const run = openIdb('rando-db', 1, (d) => {
        d.createObjectStore('kv');
        d.createObjectStore('history', { keyPath: 'id' });
    });
    return {
        get: (k) => run('kv', 'readonly', (s) => s.get(k)),
        set: (k, v) => run('kv', 'readwrite', (s) => s.put(v, k)),
        del: (k) => run('kv', 'readwrite', (s) => s.delete(k)),
        historyAll: () => run('history', 'readonly', (s) => s.getAll()),
        historyPut: (v) => run('history', 'readwrite', (s) => s.put(v)),
        historyDel: (id) => run('history', 'readwrite', (s) => s.delete(id))
    };
})();

/* =====================================================================
   CARTE & FONDS DE CARTE
   ===================================================================== */
const DEFAULT_VIEW = { center: [44.85, 6.35], zoom: 13 };
const savedView = store.get('view', null);

const map = L.map('map', {
    zoomControl: false,
    maxZoom: MAP_MAX_ZOOM,
    // Rotation de la carte (extension leaflet-rotate) : pilotée par le bouton d'orientation,
    // jamais au doigt (pas de rotation accidentelle)
    rotate: true, bearing: 0, rotateControl: false, touchRotate: false, touchPitch: false,
    shiftKeyRotate: false, pitchDrag: false
}).setView(
    savedView ? savedView.center : DEFAULT_VIEW.center,
    savedView ? savedView.zoom : DEFAULT_VIEW.zoom
);

/* Pincement fluide : à chaque image du pincement, leaflet-rotate appelait _animateZoomNoDelay,
   qui déclenche un « fin de déplacement » complet (rechargement des tuiles, trace entièrement
   redessinée, position enregistrée...) jusqu'à 60 fois par seconde : carte saccadée et trace
   coupée ou à la mauvaise échelle. Sans lui, le pincement agrandit simplement ce qui est affiché,
   comme Leaflet d'origine, et tout est mis à jour une seule fois quand on lâche. */
map._animateZoomNoDelay = function () {};

map.on('moveend', () => {
    const c = map.getCenter();
    store.set('view', { center: [c.lat, c.lng], zoom: map.getZoom() });
});

/* nativeMax : dernier niveau publié par le fournisseur. Au-delà (jusqu'à MAP_MAX_ZOOM),
   la carte agrandit les tuiles de ce niveau. C'est aussi le niveau téléchargé en hors-ligne
   (option « Maximum »). offline : fond coché par défaut dans « Cartes hors-ligne ». */
const BASES = {
    'OpenTopoMap': {
        url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
        subdomains: 'abc', nativeMax: 17, mbPerTile: 0.025, offline: true,
        attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)'
    },
    'Plan IGN': {
        url: 'https://data.geopf.fr/wmts?REQUEST=GetTile&SERVICE=WMTS&VERSION=1.0.0&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
        nativeMax: 18, mbPerTile: 0.025, offline: true,
        attribution: '&copy; <a href="https://geoservices.ign.fr">IGN</a> Géoplateforme'
    },
    // SCAN 25 : données IGN à accès restreint (endpoint "private" + clé, voir IGN_SCAN_KEY)
    'SCAN 25 IGN': {
        url: 'https://data.geopf.fr/private/wmts?apikey=' + IGN_SCAN_KEY + '&REQUEST=GetTile&SERVICE=WMTS&VERSION=1.0.0&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&LAYER=GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN25TOUR&EXCEPTIONS=text/xml&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
        nativeMax: 16, mbPerTile: 0.04, offline: true,
        attribution: 'SCAN 25&reg; &copy; <a href="https://geoservices.ign.fr">IGN</a>'
    },
    'Photo aérienne IGN': {
        url: 'https://data.geopf.fr/wmts?REQUEST=GetTile&SERVICE=WMTS&VERSION=1.0.0&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
        nativeMax: 19, mbPerTile: 0.05, offline: false,
        attribution: 'Photographies a&eacute;riennes &copy; <a href="https://geoservices.ign.fr">IGN</a> G&eacute;oplateforme'
    }
};

/* =====================================================================
   TUILES : cache local d'abord, puis réseau, puis tuile parente agrandie
   Tout se fait dans la page (et non dans le service worker) : ça marche à
   l'identique dans le navigateur et dans les applis Android et iPhone.
   ===================================================================== */
/* Clé de cache d'une tuile : son URL avec le sous-domaine « a » (une seule clé par tuile).
   Format identique à celui des versions précédentes : les zones déjà téléchargées restent valables. */
function tileKey(baseName, c) {
    return L.Util.template(BASES[baseName].url, { s: 'a', x: c.x, y: c.y, z: c.z });
}
function tileFetchUrl(baseName, c) {
    const b = BASES[baseName];
    const s = b.subdomains ? b.subdomains[Math.abs(c.x + c.y) % b.subdomains.length] : 'a';
    return L.Util.template(b.url, { s, x: c.x, y: c.y, z: c.z });
}

const tileStore = (() => {
    const ok = Offline.ok;
    let savedP = null, browseP = null, puts = 0;
    const saved = () => savedP || (savedP = Offline.open(TILE_CACHE));
    const browse = () => browseP || (browseP = Offline.open(BROWSE_CACHE));
    const asResponse = (blob) => new Response(blob, { headers: { 'Content-Type': blob.type || 'image/png' } });
    return {
        ok,
        reset() { savedP = null; browseP = null; },
        saved,
        async match(key) {
            if (!ok) return null;
            try { return (await (await saved()).match(key)) || (await (await browse()).match(key)) || null; }
            catch { return null; }
        },
        async matchSaved(key) {
            if (!ok) return null;
            try { return (await (await saved()).match(key)) || null; } catch { return null; }
        },
        async matchBrowse(key) {
            if (!ok) return null;
            try { return (await (await browse()).match(key)) || null; } catch { return null; }
        },
        async putBrowse(key, blob) {
            if (!ok) return;
            try {
                await (await browse()).put(key, asResponse(blob));
                if (++puts % 50 === 0) Offline.trim(BROWSE_CACHE, MAX_BROWSE_TILES).catch(() => {});
            } catch { /* quota */ }
        },
        async putSaved(key, blob) { await (await saved()).put(key, asResponse(blob)); }
    };
})();

function base64ToBlob(b64, type) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
}

/* Télécharge une tuile. Renvoie { blob } ou { status } (0 = réseau indisponible).
   Dans l'appli, si le navigateur intégré refuse la requête (CORS), on passe par le module HTTP natif. */
async function fetchTile(url) {
    if (navigator.onLine === false) return { status: 0 };
    try {
        const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
        if (!res.ok) return { status: res.status };
        const type = res.headers.get('content-type') || '';
        if (type && !type.startsWith('image/')) return { status: 415 };   // l'IGN renvoie du XML en cas d'erreur
        return { blob: await res.blob() };
    } catch (e) {
        if (NATIVE && NATIVE.CapacitorHttp) {
            try {
                const r = await NATIVE.CapacitorHttp.get({ url, responseType: 'blob' });
                if (r.status < 200 || r.status >= 300) return { status: r.status };
                const h = r.headers || {};
                const type = h['Content-Type'] || h['content-type'] || 'image/png';
                if (!type.startsWith('image/')) return { status: 415 };
                return { blob: typeof r.data === 'string' ? base64ToBlob(r.data, type) : r.data };
            } catch { /* hors-ligne */ }
        }
        return { status: 0 };
    }
}

async function blobToImage(blob) {
    if (window.createImageBitmap) return createImageBitmap(blob);
    const url = URL.createObjectURL(blob);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

/* Tuile absente (hors-ligne, zoom plus fort que la zone téléchargée...) : on cherche une tuile
   parente en cache, jusqu'à 6 niveaux au-dessus, et on agrandit le morceau qui correspond. */
async function drawAncestor(baseName, canvas, c) {
    for (let dz = 1; dz <= 6 && c.z - dz >= 0; dz++) {
        const n = 2 ** dz;
        const parent = { x: Math.floor(c.x / n), y: Math.floor(c.y / n), z: c.z - dz };
        const hit = await tileStore.match(tileKey(baseName, parent));
        if (!hit) continue;
        try {
            const img = await blobToImage(await hit.blob());
            const w = img.width, part = w / n;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(img, (c.x - parent.x * n) * part, (c.y - parent.y * n) * part, part, part, 0, 0, canvas.width, canvas.height);
            if (img.close) img.close();
            return true;
        } catch { /* image illisible : on essaie le niveau au-dessus */ }
    }
    return false;
}

/* Petite mémoire vive des dernières tuiles : zoomer / dézoomer ne relit pas le stockage */
const memTiles = new Map();
const MEM_TILES_MAX = 300;
function memGet(key) {
    const b = memTiles.get(key);
    if (b) { memTiles.delete(key); memTiles.set(key, b); }
    return b || null;
}
function memPut(key, blob) {
    memTiles.set(key, blob);
    if (memTiles.size > MEM_TILES_MAX) memTiles.delete(memTiles.keys().next().value);
}

/* Image d'une tuile : mémoire, puis cartes téléchargées / déjà vues, puis réseau,
   et en dernier recours une tuile parente agrandie. */
async function tileBlob(layer, c) {
    const baseName = layer.options.baseName;
    const key = tileKey(baseName, c);
    let blob = memGet(key);
    if (blob) return blob;
    const hit = await tileStore.match(key);
    if (hit) blob = await hit.blob();
    else {
        const r = await fetchTile(tileFetchUrl(baseName, c));
        if (r.blob) { blob = r.blob; tileStore.putBrowse(key, r.blob); }
        else if (r.status) layer.fire('tilefetchfail', { status: r.status });
    }
    if (blob) { memPut(key, blob); return blob; }
    // Pas de tuile : on agrandit une tuile parente (rendu sur un canvas hors écran, converti en image)
    const size = layer.getTileSize();
    const canvas = document.createElement('canvas');
    canvas.width = size.x; canvas.height = size.y;
    if (!(await drawAncestor(baseName, canvas, c))) return null;
    return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
}

/* Tuiles en <img> (légères pour le téléphone : zoom et déplacements fluides).
   Le contenu vient de nos caches (blob), d'où une adresse « blob: » libérée dès l'affichage. */
const CachedTileLayer = L.TileLayer.extend({
    createTile(coords, done) {
        const img = document.createElement('img');
        img.alt = '';
        img.setAttribute('role', 'presentation');
        img.decoding = 'async';
        tileBlob(this, coords).then((blob) => {
            if (!blob) { done(new Error('Tuile indisponible'), img); return; }
            const url = URL.createObjectURL(blob);
            img.onload = () => { URL.revokeObjectURL(url); done(null, img); };
            img.onerror = () => { URL.revokeObjectURL(url); done(new Error('Image illisible'), img); };
            img.src = url;
        }).catch((e) => done(e, img));
        return img;
    }
});

const baseLayers = {};
Object.keys(BASES).forEach((name) => {
    const b = BASES[name];
    baseLayers[name] = new CachedTileLayer(b.url, {
        baseName: name, maxNativeZoom: b.nativeMax, maxZoom: MAP_MAX_ZOOM, attribution: b.attribution,
        // Pendant un pincement, on agrandit les tuiles affichées et on charge le bon niveau à la fin
        // (au lieu de recharger chaque niveau traversé) ; on garde plus de tuiles autour de l'écran.
        updateWhenZooming: false, keepBuffer: 3
    });
});

// SCAN 25 : si les tuiles sont refusées (clé invalide), on prévient une seule fois
let scanWarned = false;
let scanErrors = 0;
baseLayers['SCAN 25 IGN'].on('tilefetchfail', (e) => {
    if (scanWarned || ![401, 403, 415].includes(e.status)) return;
    if (++scanErrors >= 8) {
        scanWarned = true;
        toast('SCAN 25 indisponible : accès IGN refusé ou clé invalide. Voir IGN_SCAN_KEY dans app.js.', 7000);
    }
});

let currentBase = store.get('base', 'OpenTopoMap');
if (!BASES[currentBase]) currentBase = 'OpenTopoMap';
baseLayers[currentBase].addTo(map);

// Gardé dans window : poi.js y ajoute la couche « Sommets, cols, lacs, refuges »
window.layersControl = L.control.layers(baseLayers, null, { position: 'topright' }).addTo(map);
map.on('baselayerchange', (e) => {
    currentBase = e.name;
    store.set('base', e.name);
});

/* =====================================================================
   ÉTAT GLOBAL
   ===================================================================== */
let track = null;                      // trace chargée (voir buildTrack)
let savedTrace = null;                 // dernière trace GPX mémorisée { name, pts } (non affichée au démarrage)
const trackLayer = L.layerGroup().addTo(map);
let profileMarker = null;              // point survolé sur le profil altimétrique
let elevationChart = null;
let chartIdx = [];                     // index de la trace pour chaque point du graphique
const nav = { idx: 0 };

let watchId = null;
let gpsMode = 'off';                   // 'off' | 'follow' | 'free'
let lastFix = null;
let userMarker = null, userAccuracyCircle = null;
let altitudeBuffer = [];

const liveLine = L.polyline([], { color: '#e5484d', weight: 4 }).addTo(map);
const rec = {
    active: false, paused: false, id: null, startedAt: null,
    points: [], activeMs: 0, lastResume: null, dist: 0, gain: 0, loss: 0, ref: null, gap: false,
    // Appli Android : curseur dans le journal GPS natif + bornes des points à prendre
    logId: 0, ignoreBefore: 0, ignoreAfter: Infinity, rejected: 0, altBuf: []
};

const gpsBtn = $('gps-btn');
const recordBtn = $('record-btn');

// Bouton unique « position + orientation », en haut à droite, sous le choix du fond de carte
const LocateControl = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
        const box = L.DomUtil.create('div', 'locate-control');
        box.appendChild(gpsBtn);
        L.DomEvent.disableClickPropagation(box);
        return box;
    }
});
new LocateControl().addTo(map);

const pauseBtn = $('pause-btn');
const fileInput = $('gpx-file');
const fileLabel = $('file-label');
const elevationContainer = $('elevation-container');

function setStatus(text, cls = 'idle') {
    const el = $('nav-status');
    el.textContent = text;
    el.className = cls;
}

/* =====================================================================
   GPX : LECTURE
   ===================================================================== */
function parseGpx(text, fallbackName) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX invalide');

    let nodes = Array.from(doc.getElementsByTagName('trkpt'));
    if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('rtept'));

    const pts = nodes.map((n) => {
        const eleNode = n.getElementsByTagName('ele')[0];
        const ele = eleNode ? parseFloat(eleNode.textContent) : NaN;
        return {
            lat: parseFloat(n.getAttribute('lat')),
            lng: parseFloat(n.getAttribute('lon')),
            ele: Number.isFinite(ele) ? ele : null
        };
    }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

    if (pts.length < 2) throw new Error('Aucune trace trouvée dans ce fichier');

    const nameNode = doc.getElementsByTagName('name')[0];
    const name = (nameNode && nameNode.textContent.trim()) || fallbackName || 'Trace';
    return { name, pts };
}

/* =====================================================================
   TRACE : CALCULS (distances cumulées, dénivelé, altitudes)
   ===================================================================== */
function movingAverage(values, radius) {
    return values.map((_, i) => {
        let sum = 0, n = 0;
        for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
            sum += values[j]; n++;
        }
        return sum / n;
    });
}

/* UNIQUE fonction de calcul du dénivelé : utilisée pour les traces GPX, pour les sorties
   enregistrées (à la fin de la sortie) et pour l'historique. Les chiffres sont donc
   toujours cohérents entre eux.
   Entrée : tableau d'altitudes (null/undefined autorisés = trous).
   Sortie : null si aucune altitude, sinon { eles (trous comblés), gain, loss, max, min, cumGain }. */
function computeElevation(rawEles) {
    const isValid = (e) => e !== null && e !== undefined && Number.isFinite(e);
    const n = rawEles.length;
    if (!n || !rawEles.some(isValid)) return null;

    // Comble les trous d'altitude
    const eles = new Array(n);
    let last = rawEles.find(isValid);
    for (let i = 0; i < n; i++) {
        if (isValid(rawEles[i])) last = rawEles[i];
        eles[i] = last;
    }

    // Lissage puis seuil d'hystérésis
    const smooth = movingAverage(eles, 2);
    const cumGain = new Array(n).fill(0);
    let gain = 0, loss = 0, ref = smooth[0];
    let max = -Infinity, min = Infinity;
    for (let i = 0; i < n; i++) {
        const d = smooth[i] - ref;
        if (d >= ELE_THRESHOLD) { gain += d; ref = smooth[i]; }
        else if (d <= -ELE_THRESHOLD) { loss -= d; ref = smooth[i]; }
        cumGain[i] = gain;
        // Boucle (et non Math.max(...eles)) : pas de dépassement de pile sur les gros fichiers
        if (eles[i] > max) max = eles[i];
        if (eles[i] < min) min = eles[i];
    }
    return { eles, gain, loss, max, min, cumGain };
}

function buildTrack(name, rawPts) {
    // gap : premier point après une pause (sortie enregistrée) → nouveau tronçon, pas de distance comptée
    const pts = rawPts.map((p) => (p.gap ? { lat: p.lat, lng: p.lng, ele: p.ele, gap: true } : { lat: p.lat, lng: p.lng, ele: p.ele }));
    const n = pts.length;

    const cum = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
        cum[i] = cum[i - 1] + (pts[i].gap ? 0 : haversine(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng));
    }

    const stats = computeElevation(pts.map((p) => p.ele));
    const hasEle = stats !== null;
    let cumGain = new Array(n).fill(0);
    let gain = 0, loss = 0, max = null, min = null;

    if (hasEle) {
        pts.forEach((p, i) => { p.ele = stats.eles[i]; });
        ({ gain, loss, max, min, cumGain } = stats);
    }

    const bounds = L.latLngBounds(pts.map((p) => [p.lat, p.lng]));
    return { name, pts, cum, cumGain, total: cum[n - 1], gain, loss, max, min, hasEle, bounds };
}

function displayTrack(t, { fit = true } = {}) {
    track = t;
    trackLayer.clearLayers();
    nav.idx = 0;

    const latLngs = t.pts.map((p) => [p.lat, p.lng]);
    // Un tronçon par reprise après pause : pas de ligne droite tracée pendant les arrêts
    L.polyline(segments(t.pts), { color: '#1c64f2', weight: 5, opacity: 0.9 }).addTo(trackLayer);
    L.marker(latLngs[0], { icon: L.divIcon({ className: '', html: '<div class="pin pin-start"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }) }).addTo(trackLayer);
    L.marker(latLngs[latLngs.length - 1], { icon: L.divIcon({ className: '', html: '<div class="pin pin-end"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }) }).addTo(trackLayer);

    if (fit) map.fitBounds(t.bounds, { padding: [30, 30] });

    setStat('stat-dist', fmtKm(t.total));
    setStat('stat-dist-left', fmtKm(t.total));
    setStat('stat-progress', '0%');
    if (t.hasEle) {
        setStat('stat-elev-gain', '+' + Math.round(t.gain) + 'm');
        setStat('stat-elev-loss', '-' + Math.round(t.loss) + 'm');
        setStat('stat-elev-left', '+' + Math.round(t.gain) + 'm');
        setStat('stat-max-alt', Math.round(t.max) + 'm');
        setStat('stat-min-alt', Math.round(t.min) + 'm');
    } else {
        ['stat-elev-gain', 'stat-elev-loss', 'stat-elev-left', 'stat-max-alt', 'stat-min-alt'].forEach((id) => setStat(id, '–'));
    }

    fileLabel.title = t.name;
    initElevationChart();
    setStatus('Trace chargée - Prêt', 'idle');
    refreshTraceMenu();
}

/* Retire la trace de la carte. Elle reste mémorisée : on peut la rouvrir ou l'oublier depuis le menu. */
function clearTrack() {
    track = null;
    trackLayer.clearLayers();
    if (profileMarker) { map.removeLayer(profileMarker); profileMarker = null; }
    nav.idx = 0;
    if (elevationChart) { elevationChart.destroy(); elevationChart = null; }
    elevationContainer.hidden = true;
    ['stat-dist', 'stat-dist-left', 'stat-progress', 'stat-elev-gain', 'stat-elev-loss',
        'stat-elev-left', 'stat-max-alt', 'stat-min-alt'].forEach((id) => setStat(id, '–'));
    fileLabel.title = '';
    if (lastFix) setStatus(`GPS actif (±${Math.round(lastFix.accuracy)} m)`, 'idle');
    else setStatus('En attente d\'une trace...', 'idle');
    refreshTraceMenu();
}

/* Boutons du menu liés à la trace : Retirer / Rouvrir / Oublier */
function refreshTraceMenu() {
    $('clear-trace-btn').hidden = !track;
    if (track && window.View3D) View3D.preload(track);   // prépare la 3D en arrière-plan
    $('reopen-trace-btn').hidden = !(savedTrace && !track);
    $('forget-trace-btn').hidden = !(savedTrace && !track);
    if (savedTrace) $('reopen-trace-btn').lastElementChild.textContent = 'Rouvrir « ' + savedTrace.name + ' »';
}

/* =====================================================================
   PROFIL ALTIMÉTRIQUE (Chart.js) + lien avec la carte
   ===================================================================== */
function initElevationChart() {
    if (elevationChart) { elevationChart.destroy(); elevationChart = null; }
    if (!track || !track.hasEle) { updateElevationVisibility(); return; }

    const n = track.pts.length;
    const step = Math.max(1, Math.ceil(n / 400));
    chartIdx = [];
    const data = [];
    for (let i = 0; i < n; i += step) {
        chartIdx.push(i);
        data.push({ x: track.cum[i] / 1000, y: Math.round(track.pts[i].ele) });
    }
    if (chartIdx[chartIdx.length - 1] !== n - 1) {
        chartIdx.push(n - 1);
        data.push({ x: track.total / 1000, y: Math.round(track.pts[n - 1].ele) });
    }

    const ctx = $('elevation-chart').getContext('2d');
    elevationChart = new Chart(ctx, {
        type: 'line',
        data: {
            datasets: [
                {
                    data,
                    borderColor: cssVar('--accent'),
                    backgroundColor: cssVar('--accent-soft'),
                    borderWidth: 2,
                    fill: true,
                    pointRadius: 0,
                    tension: 0.2
                },
                {
                    // Position actuelle de l'utilisateur sur le profil
                    type: 'scatter',
                    data: [],
                    pointRadius: 6,
                    pointBackgroundColor: cssVar('--rec'),
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            locale: 'fr-FR',
            interaction: { mode: 'nearest', axis: 'x', intersect: false },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: {
                x: { type: 'linear', display: false, min: 0, max: track.total / 1000 },
                y: { ticks: { font: { size: 10 } } }
            },
            onClick: onChartPointer,
            onHover: onChartPointer
        }
    });
    updateElevationVisibility();
}

function onChartPointer(evt, _active, chart) {
    const els = chart.getElementsAtEventForMode(evt, 'nearest', { axis: 'x', intersect: false }, true)
        .filter((e) => e.datasetIndex === 0);
    if (!els.length || !track) return;
    showProfileMarker(chartIdx[els[0].index]);
}

function showProfileMarker(i) {
    const p = track.pts[i];
    if (!profileMarker) {
        profileMarker = L.circleMarker([p.lat, p.lng], {
            radius: 8, color: '#ffffff', weight: 3, fillColor: '#e5484d', fillOpacity: 1
        }).addTo(map);
    } else {
        profileMarker.setLatLng([p.lat, p.lng]);
    }
    clearTimeout(showProfileMarker._t);
    showProfileMarker._t = setTimeout(() => {
        if (profileMarker) { map.removeLayer(profileMarker); profileMarker = null; }
    }, 8000);
}

function updateChartPosition(along, ele) {
    if (!elevationChart) return;
    elevationChart.data.datasets[1].data = [{ x: along / 1000, y: Math.round(ele) }];
    elevationChart.update('none');
}

/* =====================================================================
   CHARGEMENT D'UN FICHIER GPX
   ===================================================================== */
fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
        const text = await file.text();
        const { name, pts } = parseGpx(text, file.name.replace(/\.gpx$/i, ''));
        savedTrace = { name, pts };
        displayTrack(buildTrack(name, pts));
        closePanel('menu-panel');
        await safe(() => db.set('gpx', savedTrace));
        // Gardé aussi dans « Mes itinéraires » (onglet Itinéraires), disponible hors-ligne
        if (window.Itineraires) safe(() => window.Itineraires.saveToLib({ name, pts, source: 'gpx' }));
    } catch (err) {
        toast(err.message);
    } finally {
        fileInput.value = ''; // permet de recharger le même fichier
    }
});

$('clear-trace-btn').addEventListener('click', () => {
    clearTrack();
    closePanel('menu-panel');
    toast('Trace retirée (toujours en mémoire : menu → Rouvrir).');
});

$('reopen-trace-btn').addEventListener('click', () => {
    if (!savedTrace) return;
    displayTrack(buildTrack(savedTrace.name, savedTrace.pts));
    closePanel('menu-panel');
});

$('forget-trace-btn').addEventListener('click', async () => {
    if (!savedTrace || !confirm('Oublier définitivement « ' + savedTrace.name + ' » ?')) return;
    savedTrace = null;
    await safe(() => db.del('gpx'));
    refreshTraceMenu();
    toast('Trace oubliée.');
});

/* =====================================================================
   GÉOLOCALISATION (un seul flux GPS, démarré à la demande)
   ===================================================================== */
function smoothAltitude(newAlt) {
    altitudeBuffer.push(newAlt);
    if (altitudeBuffer.length > 5) altitudeBuffer.shift();
    return Math.round(altitudeBuffer.reduce((a, b) => a + b, 0) / altitudeBuffer.length);
}

function setGpsMode(mode) {
    gpsMode = mode;
    orientation.refreshButton();
}

function startGps() {
    if (watchId !== null) return;
    orientation.startCompass();
    if (NATIVE) { watchId = 'native'; startNativeGps(); return; }
    if (!('geolocation' in navigator)) { toast('La géolocalisation n\'est pas disponible sur cet appareil.'); return; }
    watchId = navigator.geolocation.watchPosition(onPosition, onGpsError, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000
    });
}

function stopGps() {
    if (watchId !== null) {
        if (NATIVE) stopNativeGps(); else navigator.geolocation.clearWatch(watchId);
        watchId = null;
    }
    [userMarker, userAccuracyCircle].forEach((l) => { if (l) map.removeLayer(l); });
    userMarker = userAccuracyCircle = null;
    lastFix = null;
    altitudeBuffer = [];
    orientation.stopCompass();
}

function onGpsError(err) {
    console.error('Erreur de géolocalisation :', err);
    if (err.code === 1) {
        toast(IS_IOS ? 'Accès à la position refusé. Va dans Réglages > Confidentialité et sécurité > Service de localisation > MyRando.'
            : 'Accès à la position refusé. Autorise la localisation dans les réglages.', 7000);
        if (!rec.active) { setGpsMode('off'); stopGps(); }
    } else {
        setStatus('Signal GPS faible…', 'warn');
    }
}

function userIcon() {
    return L.divIcon({
        className: 'me-marker',
        html: '<div class="me"><div class="me-dir" hidden></div><div class="me-dot"></div></div>',
        iconSize: [56, 56], iconAnchor: [28, 28]
    });
}

function onPosition(position) {
    const c = position.coords;
    const lat = c.latitude, lng = c.longitude, accuracy = c.accuracy;
    const userLatLng = [lat, lng];
    const alt = (c.altitude === null || c.altitude === undefined || Number.isNaN(c.altitude)) ? null : smoothAltitude(c.altitude);
    const speed = c.speed || 0;
    const speedKmh = speed * 3.6;

    lastFix = { lat, lng, alt, accuracy, t: position.timestamp };

    // Point bleu + flèche de direction (boussole du téléphone, cap GPS en secours) + cercle de précision
    if (!userMarker) {
        userAccuracyCircle = L.circle(userLatLng, { radius: accuracy, color: '#1a73e8', fillColor: '#1a73e8', fillOpacity: 0.12, weight: 1, interactive: false }).addTo(map);
        userMarker = L.marker(userLatLng, { icon: userIcon(), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(map);
    } else {
        userMarker.setLatLng(userLatLng);
        userAccuracyCircle.setLatLng(userLatLng);
        userAccuracyCircle.setRadius(accuracy);
    }
    if (c.heading !== null && c.heading !== undefined && Number.isFinite(c.heading) && speed > 0.8) orientation.onGpsCourse(c.heading);
    orientation.refreshMarker();

    setStat('stat-speed', speedKmh.toFixed(1) + ' km/h');
    if (alt !== null) setStat('stat-alt', alt + 'm');

    if (track) updateNavigation(lat, lng);
    else setStatus(`GPS actif (±${Math.round(accuracy)} m)`, 'idle');

    // Centrage automatique : on garde le zoom choisi par l'utilisateur
    if (gpsMode === 'follow') map.panTo(userLatLng, { animate: true });

    // Enregistrement : dans l'appli, les points viennent du journal natif (voir pullNativeLog)
    if (rec.active && !rec.paused) {
        if (hasNativeLog()) schedulePull();
        else onRecordFix({ lat, lng, alt, accuracy, t: position.timestamp });
    }
}

/* =====================================================================
   ORIENTATION DE LA CARTE : nord en haut / sens de la marche
   ===================================================================== */
const orientation = (() => {
    let mode = 'north';           // 'north' | 'heading'
    let heading = null;           // cap en degrés (0 = nord, sens horaire)
    let compassAt = 0;            // dernière mesure de la boussole du téléphone
    let compassOn = false;
    let raf = 0;
    const absoluteEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';

    const angleDiff = (a, b) => ((a - b + 540) % 360) - 180;
    const smooth = (prev, next, k) => (prev === null ? next : (prev + k * angleDiff(next, prev) + 360) % 360);
    const D = Math.PI / 180;

    /* Direction « devant moi » du téléphone, d'après ses capteurs (0 = nord, sens horaire).
       À plat : c'est le haut de l'écran. Tenu incliné ou debout : la direction où il pointe.
       On additionne les deux vecteurs horizontaux (haut de l'écran + dos du téléphone),
       ce qui reste stable quelle que soit l'inclinaison. */
    function phoneHeading(alpha, beta, gamma) {
        const a = alpha * D, b = (beta || 0) * D, g = (gamma || 0) * D;
        const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), sg = Math.sin(g), cg = Math.cos(g);
        const e = -sa * cb + (-ca * sg - sa * sb * cg);      // composante est
        const n = ca * cb + (-sa * sg + ca * sb * cg);       // composante nord
        if (Math.hypot(e, n) < 0.15) return null;            // téléphone à l'envers / indéterminé
        return (Math.atan2(e, n) / D + 360) % 360;
    }

    function onCompass(e) {
        let h = null;
        if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;           // iPhone
        else if ((e.type === 'deviceorientationabsolute' || e.absolute === true) && typeof e.alpha === 'number') h = phoneHeading(e.alpha, e.beta, e.gamma);
        if (h === null || Number.isNaN(h)) return;
        const screenAngle = (screen.orientation && screen.orientation.angle) || 0;
        h = (h + screenAngle + 360) % 360;
        compassAt = Date.now();
        heading = smooth(heading, h, 0.15);                  // filtre le tremblement de la boussole
        schedule();
    }

    /* Affichage fluide : la carte rejoint le cap à chaque image, sans à-coups */
    function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
    function frame() {
        raf = 0;
        refreshMarker();
        if (mode !== 'heading' || heading === null) return;
        const target = (360 - heading) % 360;   // leaflet-rotate tourne en sens horaire : bearing = -cap
        const diff = angleDiff(target, map.getBearing());
        if (Math.abs(diff) < 0.4) return;
        map.setBearing((map.getBearing() + (Math.abs(diff) < 2 ? diff : diff * 0.35) + 360) % 360);
        schedule();
    }

    function refreshMarker() {
        if (!userMarker) return;
        const el = userMarker.getElement();
        const dir = el && el.querySelector('.me-dir');
        if (!dir) return;
        dir.hidden = heading === null;
        if (heading !== null) dir.style.transform = `rotate(${heading + map.getBearing()}deg)`;   // angle à l'écran
    }

    /* Le bouton montre l'état : viseur (éteint, actif ou centré sur moi), boussole quand la carte tourne */
    let shownIcon = '';
    function refreshButton() {
        const name = mode === 'heading' ? 'compass' : 'locate';
        if (name !== shownIcon) { gpsBtn.innerHTML = icon(name); shownIcon = name; }
        gpsBtn.classList.toggle('follow', gpsMode === 'follow');
        gpsBtn.classList.toggle('on', gpsMode === 'free');
        gpsBtn.title = gpsMode !== 'follow' ? 'Me localiser'
            : mode === 'heading' ? 'Carte orientée selon le téléphone (toucher : nord en haut)'
            : 'Centré sur moi (toucher : orienter la carte selon le téléphone)';
        const needle = gpsBtn.querySelector('svg');
        if (needle) needle.style.transform = mode === 'heading' ? `rotate(${map.getBearing()}deg)` : '';   // l'aiguille montre le nord
    }

    /* iPhone/iPad (iOS 13+) : la boussole n'envoie rien tant que l'utilisateur n'a pas accepté.
       La demande doit partir directement d'un toucher (bouton). Sur Android, rien à demander. */
    let permission = (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') ? 'ask' : 'granted';
    function askPermission() {
        if (permission !== 'ask') return Promise.resolve(permission);
        permission = 'pending';
        return DeviceOrientationEvent.requestPermission()
            .then((r) => { permission = r === 'granted' ? 'granted' : 'denied'; return permission; })
            .catch(() => { permission = 'ask'; return 'ask'; });   // refusé hors geste : on redemandera au prochain toucher
    }

    function setMode(m) {
        mode = m;
        if (m === 'north') map.setBearing(0);
        else schedule();
        refreshButton();
    }

    function toggle() {
        if (mode === 'heading') { setMode('north'); toast('Nord en haut'); return; }
        askPermission().then((p) => {
            if (p === 'denied') toast('Accès à la boussole refusé : la carte suivra le cap GPS. Pour l\'autoriser, ferme et rouvre MyRando.', 6000);
        });
        setMode('heading');
        toast('Carte orientée selon le téléphone. Si elle dérive : fais un 8 avec le téléphone pour calibrer la boussole.', 5000);
        setTimeout(() => {
            if (mode === 'heading' && Date.now() - compassAt > 3000) toast('Boussole du téléphone introuvable : la carte suivra le cap GPS en marchant.', 5000);
        }, 3000);
    }
    refreshButton();
    map.on('rotate', () => { refreshButton(); refreshMarker(); });

    return {
        get mode() { return mode; },
        setMode,
        toggle,
        refreshButton,
        refreshMarker,
        askPermission,
        // Cap GPS : seulement si la boussole ne répond pas (téléphone sans capteur, ou boussole muette)
        onGpsCourse(h) {
            if (Date.now() - compassAt < 3000) return;
            heading = smooth(heading, h, 0.5);
            schedule();
        },
        startCompass() {
            if (compassOn) return;
            compassOn = true;
            window.addEventListener(absoluteEvent, onCompass, true);
        },
        stopCompass() {
            compassOn = false;
            window.removeEventListener(absoluteEvent, onCompass, true);
            heading = null;
            if (mode === 'heading') setMode('north');
        },
        _phoneHeading: phoneHeading
    };
})();

/* Un toucher : me localiser. Toucher encore : orienter la carte selon le téléphone, puis nord en haut.
   Appui long : éteindre le GPS (ou seulement le centrage pendant un enregistrement). */
let gpsPressTimer = 0, gpsLongPress = false;
const cancelGpsPress = () => clearTimeout(gpsPressTimer);
gpsBtn.addEventListener('pointerdown', () => {
    gpsLongPress = false;
    cancelGpsPress();
    gpsPressTimer = setTimeout(() => {
        if (gpsMode === 'off') return;
        gpsLongPress = true;             // le « click » qui suit ne doit rien faire
        orientation.setMode('north');
        if (rec.active) { setGpsMode('free'); toast('Centrage désactivé (le GPS reste actif)'); }
        else { setGpsMode('off'); stopGps(); toast('GPS désactivé'); }
    }, 600);
});
['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => gpsBtn.addEventListener(t, cancelGpsPress));
gpsBtn.addEventListener('contextmenu', (e) => e.preventDefault());

gpsBtn.addEventListener('click', () => {
    if (gpsLongPress) { gpsLongPress = false; return; }
    if (gpsMode === 'follow') { orientation.toggle(); return; }
    orientation.askPermission();     // iPhone : la flèche de direction du point bleu utilise aussi la boussole
    setGpsMode('follow');
    startGps();
    if (lastFix) map.setView([lastFix.lat, lastFix.lng], Math.max(map.getZoom(), 15));
    else toast('Recherche du signal GPS...');
});

// Si l'utilisateur déplace la carte, on arrête de le suivre
map.on('dragstart', () => { if (gpsMode === 'follow') setGpsMode('free'); });

/* =====================================================================
   NAVIGATION : position sur la trace, distance restante
   ===================================================================== */
function nearestOnTrack(lat, lng, from, to) {
    const pts = track.pts;
    const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540;
    let best = { dist: Infinity, idx: from, along: 0 };

    for (let i = from; i < to; i++) {
        const a = pts[i], b = pts[i + 1];
        const ax = (a.lng - lng) * kx, ay = (a.lat - lat) * ky;
        const dx = (b.lng - lng) * kx - ax, dy = (b.lat - lat) * ky - ay;
        const len2 = dx * dx + dy * dy;
        let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best.dist) {
            best = { dist: d, idx: i, along: track.cum[i] + t * (track.cum[i + 1] - track.cum[i]) };
        }
    }
    return best;
}

function locateOnTrack(lat, lng) {
    const n = track.pts.length;
    const from = Math.max(0, nav.idx - NAV_WINDOW_BEHIND);
    const to = Math.min(n - 1, nav.idx + NAV_WINDOW_AHEAD);
    let r = nearestOnTrack(lat, lng, from, to);

    // Hors de la fenêtre ? On cherche sur toute la trace (perdu, raccourci, reprise...)
    if (r.dist > 100) {
        const full = nearestOnTrack(lat, lng, 0, n - 1);
        if (full.dist < r.dist) r = full;
    }
    if (r.dist < 150) nav.idx = r.idx;
    return r;
}

function updateNavigation(lat, lng) {
    if (track.pts.length < 2) return;
    const r = locateOnTrack(lat, lng);

    // Simple information, sans alerte quand on s'éloigne de la trace
    setStatus(`Trace à ${Math.round(r.dist)} m`, 'idle');

    const remaining = Math.max(0, track.total - r.along);
    setStat('stat-dist-left', fmtKm(remaining));
    if (track.total > 0) setStat('stat-progress', Math.round(Math.min(1, r.along / track.total) * 100) + '%');

    if (track.hasEle) {
        const left = Math.max(0, track.gain - track.cumGain[r.idx]);
        setStat('stat-elev-left', '+' + Math.round(left) + 'm');
        updateChartPosition(r.along, track.pts[r.idx].ele);
    }
}

/* =====================================================================
   ENREGISTREMENT LIVE
   ===================================================================== */
const elapsedMs = () => rec.activeMs + (rec.active && !rec.paused ? Date.now() - rec.lastResume : 0);

function updateRecUi() {
    recordBtn.classList.toggle('recording', rec.active);
    recordBtn.classList.toggle('paused', rec.active && rec.paused);
    recordBtn.innerHTML = rec.active ? icon('stop') + '<span>Terminer</span>' : icon('record', 'ico rec-dot') + '<span>Enregistrer</span>';
    recordBtn.title = rec.active ? 'Terminer l\'enregistrement' : 'Démarrer l\'enregistrement';
    pauseBtn.hidden = !rec.active;
    pauseBtn.innerHTML = icon(rec.paused ? 'play' : 'pause');
    pauseBtn.title = rec.paused ? 'Reprendre' : 'Pause';
}

function updateRecStats() {
    setStat('stat-time', fmtDuration(elapsedMs()));
    setStat('stat-rec-dist', fmtKm(rec.dist));
    setStat('stat-rec-gain', '+' + Math.round(rec.gain) + 'm');
    setStat('stat-rec-loss', '-' + Math.round(rec.loss) + 'm');
}

async function startRecording() {
    // Appli : on repart d'un journal GPS natif vide (les anciennes positions ne comptent pas)
    if (hasNativeLog()) await safe(() => NATIVE.BackgroundGeolocation.clearLocationLog());
    Object.assign(rec, {
        active: true, paused: false, id: Date.now(), startedAt: Date.now(),
        points: [], activeMs: 0, lastResume: Date.now(), dist: 0, gain: 0, loss: 0, ref: null, gap: false,
        logId: 0, ignoreBefore: Date.now() - 2000, ignoreAfter: Infinity, rejected: 0, altBuf: []
    });
    // Le tampon d'altitude n'est volontairement PAS vidé ici : il sert aussi à l'affichage
    // de l'altitude actuelle, le vider provoquait un saut visible au démarrage.
    liveLine.setLatLngs([]);
    startGps();
    acquireWakeLock();
    updateRecUi();
    updateRecStats();
    persistRecording();
    toast(NATIVE ? 'Enregistrement démarré. Tu peux éteindre l\'écran.' : 'Enregistrement démarré. Garde l\'écran allumé pour un suivi fiable.');
    if (PLATFORM === 'android') batteryTip();
    if (IS_IOS) iosRecordingTip();
}

/* Samsung met agressivement les applis en veille : une seule fois, on propose le bon réglage. */
function batteryTip() {
    if (store.get('batteryTipShown', false)) return;
    store.set('batteryTipShown', true);
    setTimeout(() => {
        if (confirm('Pour un suivi fiable écran éteint, règle la batterie de MyRando sur « Non restreinte » (Paramètres > Applications > MyRando > Batterie).\n\nOuvrir ces réglages maintenant ?')) {
            safe(() => NATIVE.BackgroundGeolocation.openSettings());
        }
    }, 1500);
}

/* iPhone : balayer l'appli vers le haut la ferme pour de bon, et le GPS s'arrête avec elle.
   Une position « approximative » donne des points à plusieurs kilomètres, tous refusés. */
function iosRecordingTip() {
    if (store.get('iosTipShown', false)) return;
    store.set('iosTipShown', true);
    setTimeout(() => alert('Pour un suivi fiable :\n\n• Tu peux verrouiller l\'iPhone ou changer d\'appli, mais ne ferme pas MyRando en la balayant vers le haut.\n\n• Garde « Position exacte » activée dans Réglages > Confidentialité et sécurité > Service de localisation > MyRando.'), 1500);
}

/* Logique de la pause : on ne garde aucun point, et on coupe le GPS pour économiser la batterie,
   sauf si l'utilisateur l'a lui-même activé avec le bouton de position (gpsMode !== 'off'). */
async function pauseRecording() {
    if (!rec.active || rec.paused || rec.pausing) return;
    const pausedAt = Date.now();
    // On récupère d'abord les derniers points du journal natif, puis on ignore ceux d'après la pause.
    // Pendant ce temps, le bouton est bloqué (évite une reprise avant la fin de la pause).
    rec.pausing = true;
    pauseBtn.disabled = true;
    rec.ignoreAfter = pausedAt;
    await pullNativeLog();
    rec.pausing = false;
    pauseBtn.disabled = false;
    rec.activeMs += pausedAt - rec.lastResume;
    rec.paused = true;
    releaseWakeLock();
    if (gpsMode === 'off') stopGps();
    updateRecUi();
    persistRecording();
}

function resumeRecording() {
    if (!rec.active || !rec.paused || rec.pausing) return;
    rec.paused = false;
    rec.lastResume = Date.now();
    // Après une pause, l'utilisateur a pu se déplacer : on ne compte pas la distance en ligne
    // droite jusqu'au premier nouveau point, et on repart d'une altitude de référence neuve.
    rec.gap = true;
    rec.ref = null;
    rec.altBuf = [];
    rec.ignoreBefore = Date.now();
    rec.ignoreAfter = Infinity;
    startGps();
    acquireWakeLock();
    updateRecUi();
}

/* Fabrique l'entrée d'historique. Le dénivelé est recalculé à partir des points enregistrés
   avec computeElevation(), la même fonction que pour les traces GPX. */
function makeEntry(src, durationMs) {
    const stats = computeElevation(src.points.map((p) => p.alt));
    return {
        id: src.id,
        startedAt: src.startedAt,
        name: 'Sortie du ' + new Date(src.startedAt).toLocaleDateString('fr-FR'),
        points: src.points,
        dist: src.dist,
        gain: stats ? stats.gain : 0,
        loss: stats ? stats.loss : 0,
        durationMs,
        endT: src.points.length ? src.points[src.points.length - 1].t : src.startedAt,
        diag: gpsDiagnostic(src.points, src.rejected || 0),
        source: PLATFORM,
        device: 'phone',
        activity: store.get('lastActivity', 'rando'),
        eleSource: 'gps'
    };
}

/* Diagnostic du suivi GPS : trous de plus de 2 min pendant lesquels on s'est déplacé de plus de 100 m
   (une pause sur place ne compte pas : l'appli n'enregistre rien tant qu'on ne bouge pas). */
function gpsDiagnostic(points, rejected) {
    let maxGap = 0, holes = 0, holesMs = 0;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        if (b.gap) continue;
        const dt = b.t - a.t;
        if (dt > 120000 && haversine(a.lat, a.lng, b.lat, b.lng) > 100) {
            holes++; holesMs += dt;
            if (dt > maxGap) maxGap = dt;
        }
    }
    return { points: points.length, holes, holesMin: Math.round(holesMs / 60000), maxGapMin: Math.round(maxGap / 60000), rejected };
}

async function stopRecording() {
    if (!confirm('Terminer et sauvegarder cette sortie ?')) return;
    rec.ignoreAfter = Date.now();
    await pullNativeLog({ evenIfPaused: false });
    const duration = elapsedMs();
    const entry = makeEntry({ id: rec.id, startedAt: rec.startedAt, points: rec.points.slice(), dist: rec.dist, rejected: rec.rejected }, duration);
    const keep = entry.points.length >= 2;

    // On sauvegarde AVANT de tout remettre à zéro : en cas d'échec, la sortie reste en pause.
    if (keep && !(await saveToHistory(entry))) {
        pauseRecording();
        toast('Sauvegarde impossible. La sortie est gardée en pause : libère de la place puis appuie sur « Terminer ».', 8000);
        return;
    }

    if (keep) backupGpx(entry);
    rec.active = false; rec.paused = false;
    if (hasNativeLog() && rec.logId) safe(() => NATIVE.BackgroundGeolocation.clearLocationLog({ upToId: rec.logId }));
    releaseWakeLock();
    liveLine.setLatLngs([]);
    updateRecUi();
    if (gpsMode === 'off') stopGps();

    if (!keep) {
        toast('Trop peu de points enregistrés : sortie ignorée.');
    } else {
        const d = entry.diag;
        toast(d.holes ? `Sortie sauvegardée. GPS : ${d.holes} coupure(s), ${d.holesMin} min au total.` : 'Sortie sauvegardée.', 5000);
        if (window.Sorties) window.Sorties.afterRecording(entry);
    }
    await safe(() => db.del('recording'));
    setStat('stat-time', '00:00:00');
}

/* true seulement si la sortie est réellement écrite dans l'historique */
async function saveToHistory(entry) {
    try { await db.historyPut(entry); return true; }
    catch (e) { console.warn(e); return false; }
}

/* Découpe les points en segments : un point marqué "gap" (reprise après pause) en ouvre un nouveau */
function segments(points) {
    const out = [[]];
    points.forEach((p) => {
        if (p.gap && out[out.length - 1].length) out.push([]);
        out[out.length - 1].push([p.lat, p.lng]);
    });
    return out;
}

function onRecordFix({ lat, lng, alt, accuracy, t }, { evenIfPaused = false } = {}) {
    if (!rec.active || (rec.paused && !evenIfPaused)) return;
    if (accuracy > MAX_ACCURACY) { rec.rejected++; return; }   // fix trop imprécis

    const last = rec.points[rec.points.length - 1];
    if (last) {
        const d = haversine(last.lat, last.lng, lat, lng);
        if (d < MIN_STEP) return;                              // pas de déplacement réel
        if (!rec.gap) rec.dist += d;                           // premier point après une pause : pas de distance
    }
    const newSegment = rec.gap && !!last;
    rec.gap = false;

    // Dénivelé en direct (valeur indicative) : l'altitude reçue est déjà lissée (smoothAltitude).
    // Le chiffre définitif est recalculé à la fin de la sortie par computeElevation().
    if (alt !== null) {
        if (rec.ref === null) rec.ref = alt;
        else {
            const diff = alt - rec.ref;
            if (diff >= ELE_THRESHOLD) { rec.gain += diff; rec.ref = alt; }
            else if (diff <= -ELE_THRESHOLD) { rec.loss -= diff; rec.ref = alt; }
        }
    }

    rec.points.push(newSegment ? { lat, lng, alt, t, gap: true } : { lat, lng, alt, t });
    if (newSegment) liveLine.setLatLngs(segments(rec.points));
    else {
        const lines = liveLine.getLatLngs();                   // pas de redessin complet
        liveLine.addLatLng([lat, lng], Array.isArray(lines[0]) ? lines[lines.length - 1] : lines);
    }
    updateRecStats();
    if (rec.points.length % 10 === 0) persistRecording();
}

function persistRecording() {
    if (!rec.active) return;
    safe(() => db.set('recording', {
        id: rec.id, startedAt: rec.startedAt, points: rec.points,
        activeMs: elapsedMs(), dist: rec.dist, gain: rec.gain, loss: rec.loss, ref: rec.ref,
        logId: rec.logId, rejected: rec.rejected
    }));
}

/* =====================================================================
   APPLI ANDROID OU IPHONE : relecture du journal GPS natif
   Le module natif écrit chaque position dans un fichier, même écran éteint. On le relit
   toutes les 5 s quand l'appli est visible, au réveil de l'écran, à la pause et à la fin.
   ===================================================================== */
let pullChain = Promise.resolve();
let pullTimer = null;

function smoothRecAlt(a) {
    rec.altBuf.push(a);
    if (rec.altBuf.length > 5) rec.altBuf.shift();
    return Math.round(rec.altBuf.reduce((s, v) => s + v, 0) / rec.altBuf.length);
}

function schedulePull() {
    if (pullTimer) return;
    pullTimer = setTimeout(() => { pullTimer = null; pullNativeLog(); }, 1500);
}

function pullNativeLog(opts = {}) {
    if (!hasNativeLog()) return Promise.resolve(0);
    const p = pullChain.then(() => readNativeLog(opts));
    pullChain = p.catch((e) => { console.warn('Journal GPS', e); return 0; });
    return pullChain;
}

/* restoreGapMs : à la reprise après fermeture de l'appli, on s'arrête au premier trou trop long
   (le journal pourrait contenir une autre utilisation du GPS, plus tard). */
async function readNativeLog({ evenIfPaused = false, restoreGapMs = 0 } = {}) {
    let added = 0;
    for (let page = 0; page < 100; page++) {
        const res = await NATIVE.BackgroundGeolocation.getLocationLog({ afterId: rec.logId || 0, limit: 2000 });
        const entries = (res && res.entries) || [];
        if (!entries.length) break;
        for (const e of entries) {
            if (!rec.active) return added;
            const t = Number(e.time) || 0;
            const last = rec.points[rec.points.length - 1];
            if (restoreGapMs && last && t - last.t > restoreGapMs) return added;
            rec.logId = e.id;
            if (rec.paused && !evenIfPaused) continue;
            if (t < rec.ignoreBefore || t > rec.ignoreAfter) continue;
            if (last && t <= last.t) continue;                  // déjà enregistré
            if (!Number.isFinite(e.latitude) || !Number.isFinite(e.longitude)) continue;
            const alt = (e.altitude === null || e.altitude === undefined || !Number.isFinite(e.altitude)) ? null : smoothRecAlt(e.altitude);
            const before = rec.points.length;
            onRecordFix({ lat: e.latitude, lng: e.longitude, alt, accuracy: Number.isFinite(e.accuracy) ? e.accuracy : 999, t }, { evenIfPaused });
            if (rec.points.length > before) added++;
        }
        if (entries.length < 2000) break;
    }
    return added;
}

setInterval(() => {
    if (rec.active && !rec.paused && document.visibilityState === 'visible') pullNativeLog();
}, LOG_PULL_MS);

async function restoreRecordingIfAny() {
    const saved = await safe(() => db.get('recording'));
    if (!saved || !saved.points) return;

    // Appli : on récupère d'abord les positions écrites par le GPS natif après la dernière sauvegarde
    if (hasNativeLog() && saved.points.length) {
        const lastT = saved.points[saved.points.length - 1].t;
        Object.assign(rec, {
            active: true, paused: false, id: saved.id, startedAt: saved.startedAt, points: saved.points,
            dist: saved.dist, gain: saved.gain, loss: saved.loss || 0, ref: saved.ref, gap: false,
            logId: saved.logId || 0, ignoreBefore: lastT + 1, ignoreAfter: Infinity, rejected: saved.rejected || 0, altBuf: []
        });
        const added = await pullNativeLog({ restoreGapMs: 30 * 60000 });
        if (added) {
            const newLastT = rec.points[rec.points.length - 1].t;
            Object.assign(saved, { points: rec.points, dist: rec.dist, gain: rec.gain, loss: rec.loss, ref: rec.ref, activeMs: saved.activeMs + (newLastT - lastT) });
        }
        saved.logId = rec.logId;
        saved.rejected = rec.rejected;
        rec.active = false;
    }
    if (saved.points.length < 2) { await safe(() => db.del('recording')); return; }

    const resume = confirm(`Une sortie n'a pas été terminée (${fmtKm(saved.dist)}, ${fmtDuration(saved.activeMs)}).\n\nOK = la reprendre\n${IS_IOS ? 'Cancel' : 'Annuler'} = la sauvegarder telle quelle`);   // boutons en anglais dans l'appli iPhone
    const entry = resume ? null : makeEntry(saved, saved.activeMs);
    const saveFailed = !resume && !(await saveToHistory(entry));
    if (resume || saveFailed) {
        Object.assign(rec, {
            active: true, paused: true, id: saved.id, startedAt: saved.startedAt,
            points: saved.points, activeMs: saved.activeMs, lastResume: null,
            dist: saved.dist, gain: saved.gain, loss: saved.loss || 0, ref: saved.ref, gap: false,
            logId: saved.logId || 0, ignoreBefore: 0, ignoreAfter: Infinity, rejected: saved.rejected || 0, altBuf: []
        });
        liveLine.setLatLngs(segments(rec.points));
        updateRecUi();
        updateRecStats();
        toast(saveFailed
            ? 'Sauvegarde impossible. La sortie est gardée en pause.'
            : 'Sortie restaurée en pause. Appuie sur Reprendre pour continuer.', 6000);
    } else {
        backupGpx(entry);
        await safe(() => db.del('recording'));
        toast('Sortie sauvegardée dans « Mes sorties ».');
    }
}

recordBtn.addEventListener('click', () => { rec.active ? stopRecording() : startRecording(); });
pauseBtn.addEventListener('click', () => { rec.paused ? resumeRecording() : pauseRecording(); });
setInterval(() => { if (rec.active && !rec.paused) updateRecStats(); }, 1000);

/* =====================================================================
   ÉCRAN ALLUMÉ PENDANT L'ENREGISTREMENT (Wake Lock)
   ===================================================================== */
let wakeLock = null;
let hiddenAt = null;

// Dans l'appli, l'enregistrement marche écran éteint. Un téléchargement (always), lui, s'arrête avec l'écran.
async function acquireWakeLock(always = false) {
    try {
        if ((always || !NATIVE) && 'wakeLock' in navigator && !wakeLock) {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => { wakeLock = null; });
        }
    } catch { /* refusé (batterie faible, etc.) */ }
}

function releaseWakeLock() {
    if (wakeLock) wakeLock.release().catch(() => {});
    wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        persistRecording();
    } else {
        if (rec.active && !rec.paused) {
            pullNativeLog().then(() => persistRecording());
            acquireWakeLock();
            if (!NATIVE && hiddenAt && Date.now() - hiddenAt > 30000) {
                toast('L\'appli était en arrière-plan : des points ont pu être manqués.', 6000);
            }
        }
        hiddenAt = null;
    }
});
window.addEventListener('pagehide', persistRecording);

/* =====================================================================
   GPX : EXPORT & PARTAGE
   ===================================================================== */
function buildGpx(name, points, startedAt) {
    const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gpx version="1.1" creator="MyRando" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
        `  <metadata><name>${escapeXml(name)}</name><time>${new Date(startedAt).toISOString()}</time></metadata>`,
        '  <trk>',
        `    <name>${escapeXml(name)}</name>`,
        '    <trkseg>'
    ];
    points.forEach((p, i) => {
        if (p.gap && i > 0) lines.push('    </trkseg>', '    <trkseg>');
        const ele = p.alt !== null && p.alt !== undefined ? `<ele>${p.alt}</ele>` : '';
        lines.push(`      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${ele}<time>${new Date(p.t).toISOString()}</time></trkpt>`);
    });
    lines.push('    </trkseg>', '  </trk>', '</gpx>');
    return lines.join('\n');
}

function gpxFilename(entry) {
    const d = new Date(entry.startedAt);
    const pad = (n) => String(n).padStart(2, '0');
    return `randonnee_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.gpx`;
}

function gpxWebFile(entry) {
    return new File([buildGpx(entry.name, entry.points, entry.startedAt)], gpxFilename(entry), { type: 'application/gpx+xml' });
}

function downloadFile(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* Fichier GPX visible dans l'explorateur du téléphone (écrit directement : l'extension est garantie).
   Android : Documents/MyRando/<nom>.gpx. iPhone : appli Fichiers, dossier MyRando
   (le dossier « Documents » de l'appli, qui porte déjà son nom). */
const GPX_FOLDER = IS_IOS ? '' : 'MyRando/';
function writeGpx(entry) {
    return NATIVE.Filesystem.writeFile({
        path: GPX_FOLDER + gpxFilename(entry), data: buildGpx(entry.name, entry.points, entry.startedAt),
        directory: 'DOCUMENTS', encoding: 'utf8', recursive: true
    });
}

/* iPhone : copie automatique de chaque sortie terminée, à récupérer même si l'appli a expiré
   (installation gratuite : 7 jours) et ne s'ouvre plus. */
function backupGpx(entry) {
    if (IS_IOS) safe(() => writeGpx(entry));
}

async function saveGpx(entry) {
    const filename = gpxFilename(entry);
    if (NATIVE) {
        try {
            await writeGpx(entry);
            toast((IS_IOS ? 'GPX enregistré dans Fichiers > Sur mon iPhone > MyRando : ' : 'GPX enregistré dans Documents/MyRando/') + filename, 6000);
        } catch (e) {
            console.warn(e);
            toast('Enregistrement impossible dans Documents : utilise « Partager ».', 6000);
        }
        return;
    }
    downloadFile(gpxWebFile(entry));
}

/* Ouvre la feuille de partage (Drive, mail, appli Suunto...). Le titre du partage est le nom
   du fichier : certaines applis (Drive) s'en servent comme nom et ajoutaient sinon « .xml ». */
async function shareGpx(entry) {
    const filename = gpxFilename(entry);
    if (NATIVE) {
        try {
            const { uri } = await NATIVE.Filesystem.writeFile({ path: filename, data: buildGpx(entry.name, entry.points, entry.startedAt), directory: 'CACHE', encoding: 'utf8' });
            await NATIVE.Share.share({ title: filename, files: [uri] });
        } catch (e) {
            if (!/cancel/i.test(String(e && e.message))) { console.warn(e); toast('Partage du GPX impossible.'); }
        }
        return;
    }
    const file = gpxWebFile(entry);
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: filename }); return; }
        catch (err) { if (err.name === 'AbortError') return; }
    }
    downloadFile(file);
}

/* =====================================================================
   HISTORIQUE DES SORTIES
   ===================================================================== */
function openPanel(id) { $(id).hidden = false; }
function closePanel(id) { $(id).hidden = true; }

document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closePanel(btn.dataset.close));
});
document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) closePanel(m.id); });
});

function makeBtn(svg, title, onClick) {
    const b = document.createElement('button');
    b.className = 'btn icon-btn';
    b.innerHTML = svg;
    b.setAttribute('aria-label', title);
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
}

$('menu-btn').addEventListener('click', () => openPanel('menu-panel'));
$('history-btn').addEventListener('click', () => { closePanel('menu-panel'); window.setPage('sorties'); });

/* =====================================================================
   CARTES HORS-LIGNE
   Une « zone » = un ensemble de tuiles téléchargées pour un ou plusieurs fonds.
   Mode « le long de la trace » : seulement une bande autour du tracé, ce qui permet de
   télécharger jusqu'au niveau de détail maximum de chaque fond sans exploser la taille.
   Liste des zones : clé 'offlinePacks' ; tuiles de chaque zone : clé 'offlinePack:<id>'.
   ===================================================================== */
const EARTH_CIRC = 40075016.686;
function lon2xf(lon, z) { return (lon + 180) / 360 * 2 ** z; }
function lat2yf(lat, z) {
    const r = lat * Math.PI / 180;
    return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z;
}

function tilesInBounds(bounds, z, out) {
    const max = 2 ** z - 1;
    const clamp = (v) => Math.max(0, Math.min(max, Math.floor(v)));
    const x0 = clamp(lon2xf(bounds.getWest(), z)), x1 = clamp(lon2xf(bounds.getEast(), z));
    const y0 = clamp(lat2yf(bounds.getNorth(), z)), y1 = clamp(lat2yf(bounds.getSouth(), z));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.add(x + ',' + y);
}

/* Tuiles d'une bande de largeur widthM (de chaque côté) autour d'une trace, au zoom z */
function tilesAlongTrack(pts, widthM, z, out) {
    const max = 2 ** z - 1;
    const lat0 = pts[0].lat;
    const tileM = EARTH_CIRC * Math.cos(lat0 * Math.PI / 180) / 2 ** z;   // largeur d'une tuile en mètres
    const r = widthM / tileM;                                                // rayon en tuiles
    const add = (fx, fy) => {
        for (let x = Math.floor(fx - r); x <= Math.floor(fx + r); x++) {
            for (let y = Math.floor(fy - r); y <= Math.floor(fy + r); y++) {
                if (x >= 0 && y >= 0 && x <= max && y <= max) out.add(x + ',' + y);
            }
        }
    };
    let px = lon2xf(pts[0].lng, z), py = lat2yf(pts[0].lat, z);
    add(px, py);
    for (let i = 1; i < pts.length; i++) {
        const nx = lon2xf(pts[i].lng, z), ny = lat2yf(pts[i].lat, z);
        const steps = Math.ceil(Math.hypot(nx - px, ny - py) / 0.5);   // un échantillon par demi-tuile
        for (let s = 1; s <= steps; s++) add(px + (nx - px) * s / steps, py + (ny - py) * s / steps);
        px = nx; py = ny;
    }
}

function offlineSelection() {
    const area = $('offline-area').value;
    const bases = Array.from(document.querySelectorAll('#offline-bases input:checked')).map((i) => i.value);
    const detail = $('offline-detail').value;
    const widthM = parseInt($('offline-width').value, 10);
    return { area, bases, detail, widthM };
}

/* Liste des tuiles à télécharger pour la sélection courante : [{ base, z, x, y }] */
function plannedTiles(sel) {
    const jobs = [];
    const bounds = map.getBounds();
    sel.bases.forEach((base) => {
        const zmax = sel.detail === 'max' ? BASES[base].nativeMax : Math.min(15, BASES[base].nativeMax);
        for (let z = OFFLINE_MIN_ZOOM; z <= zmax; z++) {
            const set = new Set();
            if (sel.area === 'track') tilesAlongTrack(track.pts, sel.widthM, z, set);
            else tilesInBounds(bounds, z, set);
            set.forEach((k) => {
                const [x, y] = k.split(',').map(Number);
                jobs.push({ base, z, x, y });
            });
        }
    });
    return jobs;
}

function fmtMo(mb) { return mb >= 1000 ? (mb / 1000).toFixed(1) + ' Go' : Math.max(1, Math.round(mb)) + ' Mo'; }

let offlinePlan = null;

function updateOfflineInfo() {
    const sel = offlineSelection();
    const info = $('offline-info');
    const start = $('offline-start');
    $('offline-width-field').hidden = sel.area !== 'track';
    offlinePlan = null;

    if (sel.area === 'track' && !track) { info.textContent = 'Charge d\'abord une trace (menu > Importer un GPX) ou choisis « Vue actuelle ».'; start.disabled = true; return; }
    if (!sel.bases.length) { info.textContent = 'Coche au moins un fond de carte.'; start.disabled = true; return; }

    const jobs = plannedTiles(sel);
    const mb = jobs.reduce((s, j) => s + BASES[j.base].mbPerTile, 0);
    const detail = sel.bases.map((b) => `${b} jusqu'au zoom ${sel.detail === 'max' ? BASES[b].nativeMax : Math.min(15, BASES[b].nativeMax)}`).join(', ');
    if (jobs.length > OFFLINE_MAX_TILES) {
        info.textContent = `Zone trop grande : ${jobs.length.toLocaleString('fr-FR')} tuiles (~${fmtMo(mb)}). Réduis la zone, la largeur ou le niveau de détail.`;
        start.disabled = true;
        return;
    }
    offlinePlan = { sel, jobs, mb };
    info.textContent = `${jobs.length.toLocaleString('fr-FR')} tuiles, environ ${fmtMo(mb)} (${detail}).`;
    start.disabled = false;
}

async function getPacks() { return (await safe(() => db.get('offlinePacks'))) || []; }
async function setPacks(packs) { await db.set('offlinePacks', packs); }

let dlAbort = false;
let dlRunning = false;

async function downloadOffline() {
    if (!offlinePlan || dlRunning) return;
    if (!tileStore.ok) { toast('Stockage des cartes indisponible sur cet appareil.'); return; }
    const { sel, jobs, mb } = offlinePlan;
    const packName = sel.area === 'track' && track ? track.name : 'Zone du ' + new Date().toLocaleDateString('fr-FR');
    if (jobs.length > OFFLINE_WARN_TILES && !confirm(`Télécharger ${jobs.length.toLocaleString('fr-FR')} tuiles (~${fmtMo(mb)}) ? Prévois du Wi-Fi et garde l'écran allumé.`)) return;

    dlRunning = true; dlAbort = false;
    const progress = $('offline-progress');
    const info = $('offline-info');
    progress.max = jobs.length; progress.value = 0; progress.hidden = false;
    $('offline-start').hidden = true; $('offline-stop').hidden = false;
    acquireWakeLock(true);

    const keys = [];
    const failedJobs = [];
    let next = 0, done = 0, bytes = 0;
    const runOne = async (j) => {
        const key = tileKey(j.base, j);
        try {
            if (await tileStore.matchSaved(key)) { keys.push(key); return true; }
            const seen = await tileStore.matchBrowse(key);          // déjà vue en naviguant : on la garde
            if (seen) { const b = await seen.blob(); await tileStore.putSaved(key, b); bytes += b.size; keys.push(key); return true; }
            const r = await fetchTile(tileFetchUrl(j.base, j));
            if (!r.blob) return false;
            await tileStore.putSaved(key, r.blob);
            bytes += r.blob.size; keys.push(key);
            return true;
        } catch (e) { console.warn(e); return false; }
    };
    const worker = async (list, retry) => {
        while (!dlAbort && next < list.length) {
            const j = list[next++];
            const ok = await runOne(j);
            if (!ok && !retry) failedJobs.push(j);
            if (!retry) { done++; progress.value = done; }
            info.textContent = (retry ? 'Nouvel essai des tuiles manquantes… ' : 'Téléchargement : ') +
                `${done.toLocaleString('fr-FR')} / ${jobs.length.toLocaleString('fr-FR')}` + (failedJobs.length ? ` (${failedJobs.length} manquantes)` : '');
        }
    };
    await Promise.all(Array.from({ length: 6 }, () => worker(jobs, false)));
    let failed = failedJobs.length;
    if (failed && !dlAbort && navigator.onLine !== false) {         // un second essai, plus doucement
        const retryList = failedJobs.slice();
        next = 0;
        const before = keys.length;
        await Promise.all(Array.from({ length: 2 }, () => worker(retryList, true)));
        failed -= keys.length - before;
    }

    // Enregistrement de la zone (même partielle : les tuiles obtenues restent utilisables)
    if (keys.length) {
        const id = Date.now();
        const cover = new Set();
        keys.forEach((k) => {
            const c = parseTileKey(k);
            if (c && c.z >= 13) cover.add((c.x >> (c.z - 13)) + ',' + (c.y >> (c.z - 13)));
        });
        const pack = {
            id, createdAt: id,
            name: packName,
            area: sel.area, widthM: sel.area === 'track' ? sel.widthM : null, bases: sel.bases, detail: sel.detail,
            count: keys.length, missing: Math.max(0, failed), bytes, cover13: Array.from(cover), partial: dlAbort
        };
        await safe(() => db.set('offlinePack:' + id, keys));
        const packs = await getPacks();
        packs.push(pack);
        await safe(() => setPacks(packs));
    }

    dlRunning = false;
    releaseWakeLock();
    progress.hidden = true;
    $('offline-start').hidden = false; $('offline-stop').hidden = true;
    toast(dlAbort ? 'Téléchargement interrompu (les tuiles obtenues sont gardées).'
        : (failed > 0 ? `Terminé, ${failed} tuiles manquantes : relance le téléchargement avec du réseau pour les compléter.` : 'Zone disponible hors-ligne.'), 6000);
    updateOfflineInfo();
    renderPacks();
}

/* Retrouve z/x/y depuis une clé (URL OpenTopoMap ou WMTS IGN) */
function parseTileKey(k) {
    let m = k.match(/\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (m) return { z: +m[1], x: +m[2], y: +m[3] };
    const z = k.match(/TILEMATRIX=(\d+)/), y = k.match(/TILEROW=(\d+)/), x = k.match(/TILECOL=(\d+)/);
    return z && x && y ? { z: +z[1], x: +x[1], y: +y[1] } : null;
}

async function deletePack(id) {
    const packs = await getPacks();
    const others = packs.filter((p) => p.id !== id);
    const keep = new Set();
    for (const p of others) ((await safe(() => db.get('offlinePack:' + p.id))) || []).forEach((k) => keep.add(k));
    const keys = (await safe(() => db.get('offlinePack:' + id))) || [];
    const cache = await tileStore.saved();
    for (const k of keys) if (!keep.has(k)) await cache.delete(k);
    await safe(() => db.del('offlinePack:' + id));
    await safe(() => setPacks(others));
}

/* Tuiles téléchargées avec une ancienne version (avant les « zones ») */
async function orphanTileKeys() {
    if (!tileStore.ok) return [];
    const known = new Set();
    for (const p of await getPacks()) ((await safe(() => db.get('offlinePack:' + p.id))) || []).forEach((k) => known.add(k));
    const all = await safe(async () => (await tileStore.saved()).keys(), []);
    return all.filter((u) => !known.has(u));
}

const packsLayer = L.layerGroup();

function showPacksOnMap(packs) {
    packsLayer.clearLayers();
    const renderer = L.canvas({ padding: 0.2 });
    let bounds = null;
    packs.forEach((p) => (p.cover13 || []).forEach((k) => {
        const [x, y] = k.split(',').map(Number);
        const n = 2 ** 13;
        const lng = (v) => v / n * 360 - 180;
        const lat = (v) => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / n))) * 180 / Math.PI;
        const b = L.latLngBounds([lat(y + 1), lng(x)], [lat(y), lng(x + 1)]);
        L.rectangle(b, { renderer, color: '#1a73e8', weight: 0, fillOpacity: 0.22, interactive: false }).addTo(packsLayer);
        bounds = bounds ? bounds.extend(b) : L.latLngBounds(b.getSouthWest(), b.getNorthEast());
    }));
    packsLayer.addTo(map);
    if (bounds) map.fitBounds(bounds, { padding: [30, 30] });
    toast('Zones hors-ligne en bleu. Elles disparaissent au prochain déplacement de la carte.', 5000);
    map.once('dragstart', () => packsLayer.remove());
}

async function renderPacks() {
    const box = $('offline-packs');
    const packs = (await getPacks()).sort((a, b) => b.createdAt - a.createdAt);
    box.textContent = '';
    if (!packs.length) {
        const p = document.createElement('p');
        p.className = 'empty';
        p.textContent = 'Aucune zone téléchargée.';
        box.appendChild(p);
    }
    packs.forEach((p) => {
        const row = document.createElement('div');
        row.className = 'history-item';
        const info = document.createElement('div');
        info.className = 'history-info';
        const title = document.createElement('strong');
        title.textContent = p.name;
        const sub = document.createElement('small');
        const what = p.area === 'track' ? `trace ± ${p.widthM >= 1000 ? p.widthM / 1000 + ' km' : p.widthM + ' m'}` : 'zone';
        sub.textContent = `${new Date(p.createdAt).toLocaleDateString('fr-FR')} · ${what} · ${p.bases.join(', ')} · ${p.count.toLocaleString('fr-FR')} tuiles, ${fmtMo(p.bytes / 1e6)}` +
            (p.missing ? ` · ${p.missing} manquantes` : '') + (p.partial ? ' · interrompue' : '');
        info.append(title, sub);
        const actions = document.createElement('div');
        actions.className = 'history-actions';
        actions.append(
            makeBtn(icon('eye'), 'Voir sur la carte', () => { closePanel('offline-panel'); showPacksOnMap([p]); }),
            makeBtn(icon('trash'), 'Supprimer cette zone', async () => {
                if (!confirm(`Supprimer la zone « ${p.name} » ?`)) return;
                await deletePack(p.id);
                renderPacks();
                toast('Zone supprimée.');
            })
        );
        row.append(info, actions);
        box.appendChild(row);
    });

    const orphans = await orphanTileKeys();
    $('offline-legacy').hidden = !orphans.length;
    $('offline-legacy-text').textContent = `Cartes téléchargées avec l'ancienne version : ${orphans.length.toLocaleString('fr-FR')} tuiles.`;
    $('offline-show').disabled = !packs.length;

    if (navigator.storage && navigator.storage.estimate) {
        const est = await safe(() => navigator.storage.estimate());
        if (est && est.usage) $('offline-storage').textContent = `Espace utilisé par MyRando : ${fmtMo(est.usage / 1e6)}.`;
    }
}

function buildOfflineBases() {
    const box = $('offline-bases-list');
    box.textContent = '';
    Object.keys(BASES).forEach((name) => {
        const lab = document.createElement('label');
        lab.className = 'check';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = name;
        cb.checked = store.get('offlineBases', null) ? store.get('offlineBases').includes(name) : BASES[name].offline;
        cb.addEventListener('change', () => {
            store.set('offlineBases', Array.from(document.querySelectorAll('#offline-bases input:checked')).map((i) => i.value));
            updateOfflineInfo();
        });
        const span = document.createElement('span');
        span.textContent = name;
        lab.append(cb, span);
        box.appendChild(lab);
    });
}
buildOfflineBases();

$('offline-btn').addEventListener('click', () => {
    closePanel('menu-panel');
    $('offline-area').value = track ? 'track' : 'view';
    openPanel('offline-panel');
    updateOfflineInfo();
    renderPacks();
});
['offline-area', 'offline-width', 'offline-detail'].forEach((id) => $(id).addEventListener('change', updateOfflineInfo));
$('offline-start').addEventListener('click', downloadOffline);
$('offline-stop').addEventListener('click', () => { dlAbort = true; });
$('offline-show').addEventListener('click', async () => { closePanel('offline-panel'); showPacksOnMap(await getPacks()); });
$('offline-legacy-del').addEventListener('click', async () => {
    const orphans = await orphanTileKeys();
    if (!confirm(`Supprimer ${orphans.length} tuiles de l'ancienne version ?`)) return;
    const cache = await tileStore.saved();
    for (const k of orphans) await cache.delete(k);
    renderPacks();
});
$('offline-purge').addEventListener('click', async () => {
    if (!confirm('Supprimer toutes les cartes téléchargées ?')) return;
    for (const p of await getPacks()) await safe(() => db.del('offlinePack:' + p.id));
    await safe(() => setPacks([]));
    await safe(() => Offline.drop(TILE_CACHE));
    tileStore.reset(); memTiles.clear();
    toast('Cartes hors-ligne supprimées.');
    renderPacks();
});

/* =====================================================================
   PANNEAU DE STATISTIQUES
   ===================================================================== */
/* Panneau réduit : seulement restant, D+ restant, temps et vitesse (la carte reste dégagée).
   Panneau déplié : profil altimétrique + toutes les statistiques. */
const toggleStatsBtn = $('toggle-stats-btn');
let statsExpanded = false;

function updateElevationVisibility() {
    const show = statsExpanded && !!track && track.hasEle && !!elevationChart;
    elevationContainer.hidden = !show;
    if (show) requestAnimationFrame(() => elevationChart && elevationChart.resize());
}

function setStatsExpanded(on) {
    statsExpanded = on;
    $('stats-more').hidden = !on;
    toggleStatsBtn.classList.toggle('open', on);
    toggleStatsBtn.setAttribute('aria-expanded', String(on));
    toggleStatsBtn.title = on ? 'Réduire' : 'Plus de statistiques';
    updateElevationVisibility();
}

toggleStatsBtn.innerHTML = icon('chevronUp');
toggleStatsBtn.addEventListener('click', () => setStatsExpanded(!statsExpanded));

/* =====================================================================
   DÉMARRAGE
   ===================================================================== */
/* =====================================================================
   APPARENCE : automatique (suit le téléphone) / clair / sombre
   ===================================================================== */
const themeMedia = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme() {
    const t = store.get('theme', 'auto');
    const dark = t === 'dark' || (t === 'auto' && themeMedia && themeMedia.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = cssVar('--surface');
    document.querySelectorAll('#theme-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
    if (window.Chart) { Chart.defaults.color = cssVar('--muted'); Chart.defaults.borderColor = cssVar('--border'); }
    if (elevationChart) initElevationChart();
    document.dispatchEvent(new CustomEvent('mr:theme'));
}
document.querySelectorAll('#theme-seg button').forEach((b) => b.addEventListener('click', () => { store.set('theme', b.dataset.t); applyTheme(); }));
if (themeMedia && themeMedia.addEventListener) themeMedia.addEventListener('change', () => { if (store.get('theme', 'auto') === 'auto') applyTheme(); });
fillIcons();
applyTheme();
updateRecUi();

(async function init() {
    $('app-version').textContent = 'Version ' + APP_VERSION;
    // Demande au téléphone de ne pas effacer cartes et sorties quand la place manque
    if (navigator.storage && navigator.storage.persist) safe(() => navigator.storage.persist());
    // La dernière trace est gardée en mémoire mais PAS affichée : on la rouvre depuis le menu
    const saved = await safe(() => db.get('gpx'));
    if (saved && saved.pts && saved.pts.length > 1) savedTrace = saved;
    refreshTraceMenu();
    // Propose de reprendre une sortie interrompue
    await restoreRecordingIfAny();
})();

// Service worker (PWA + cartes hors-ligne)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
            .then((reg) => {
                // Revérifie la version quand on revient sur l'appli (elle reste souvent ouverte en arrière-plan)
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible') reg.update().catch(() => {});
                });
            })
            .catch((err) => console.log('Erreur ServiceWorker :', err));
    });
    // Nouvelle version installée : on recharge pour l'afficher tout de suite,
    // sauf pendant un enregistrement (on ne coupe jamais une sortie en cours)
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;          // 1re installation : rien à recharger
        if (rec.active) { toast('Nouvelle version de MyRando prête : elle s\'affichera au prochain lancement.', 5000); return; }
        reloading = true;
        location.reload();
    });
}