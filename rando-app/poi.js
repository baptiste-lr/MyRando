/* =====================================================================
   MyRando : SOMMETS, COLS, LACS ET REFUGES (V2.5)
   Service commun à la vue 3D et à la couche 2D.
   - Données OpenStreetMap via Overpass, par cases de 0,1° (~11 x 8 km)
   - Chaque case est gardée 30 jours (IndexedDB) : une zone déjà vue,
     en 2D comme en 3D, s'affiche sans nouveau téléchargement.
   - Couche 2D « Sommets, cols, lacs, refuges » (en option, dans le
     sélecteur de fonds de carte), visible à partir du zoom 12.
   Chargé APRÈS app.js : réutilise map, db, store, haversine, toast, NATIVE.
   ===================================================================== */
(() => {
    const CELL = 0.1;
    const MAX_AGE = 30 * 24 * 3600 * 1000;
    const MAX_BATCH_CELLS = 36;       // une requête Overpass couvre au plus 6 x 6 cases
    const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
    const PANO_RADIUS = { peak: 45000, pass: 12000, lake: 15000, hut: 15000 };
    const MIN_ZOOM_2D = 12;

    const CATS = {
        peak: { label: 'Sommets', color: '#6b4f3a', icon: '<path d="M3 19 10 7l4 6 2-3 5 9Z"/>' },
        pass: { label: 'Cols', color: '#7048e8', icon: '<path d="M3 8c4 0 5 9 9 9s5-9 9-9"/><path d="M12 13v4"/>' },
        lake: { label: 'Lacs', color: '#1c7ed6', icon: '<path d="M3 10c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>' },
        hut: { label: 'Refuges', color: '#d9480f', icon: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>' }
    };
    const SVG = (inner, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

    // Catégories affichées : communes à la 2D et à la 3D
    const cats = Object.assign({ peak: true, pass: true, lake: true, hut: true }, store.get('v3dCats', {}));
    function setCat(k, on) {
        cats[k] = !!on;
        store.set('v3dCats', cats);
        document.dispatchEvent(new CustomEvent('mr:poicats'));
    }

    /* ---------------- Overpass ---------------- */
    function query(area) {
        // area : "(s,w,n,e)" ou { lat, lng } pour le panorama (rayon par catégorie)
        const by = (cat) => (typeof area === 'string' ? area : `(around:${PANO_RADIUS[cat]},${area.lat.toFixed(5)},${area.lng.toFixed(5)})`);
        return `[out:json][timeout:50];(
node["natural"~"^(peak|volcano)$"]["name"]${by('peak')};
node["natural"="saddle"]["name"]${by('pass')};
node["mountain_pass"="yes"]["name"]${by('pass')};
nwr["natural"="water"]["name"][!"water"]${by('lake')};
nwr["natural"="water"]["name"]["water"~"^(lake|reservoir|pond|lagoon)$"]${by('lake')};
nwr["tourism"~"^(alpine_hut|wilderness_hut)$"]["name"]${by('hut')};
);out tags center;`;
    }

    async function post(q) {
        const body = 'data=' + encodeURIComponent(q);
        let lastErr = null;
        for (const url of OVERPASS) {
            try {
                const r = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
                if (r.ok) return await r.json();
                lastErr = new Error('Overpass ' + r.status);
            } catch (e) {
                lastErr = e;
                if (NATIVE && NATIVE.CapacitorHttp) {
                    try {
                        const r = await NATIVE.CapacitorHttp.post({ url, data: body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
                        if (r.status >= 200 && r.status < 300) return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
                    } catch (e2) { lastErr = e2; }
                }
            }
        }
        throw lastErr || new Error('Overpass indisponible');
    }

    function parse(json) {
        const out = [];
        (json.elements || []).forEach((el) => {
            const tg = el.tags || {};
            const lat = el.lat != null ? el.lat : el.center && el.center.lat;
            const lng = el.lon != null ? el.lon : el.center && el.center.lon;
            if (lat == null || lng == null || !tg.name) return;
            let cat = null;
            if (tg.natural === 'peak' || tg.natural === 'volcano') cat = 'peak';
            else if (tg.natural === 'saddle' || tg.mountain_pass === 'yes') cat = 'pass';
            else if (tg.natural === 'water') cat = 'lake';
            else if (tg.tourism === 'alpine_hut' || tg.tourism === 'wilderness_hut') cat = 'hut';
            if (!cat) return;
            const ele = parseFloat(String(tg.ele || '').replace(',', '.'));
            const prom = parseFloat(String(tg.prominence || '').replace(',', '.'));
            out.push({
                id: el.type[0] + el.id, cat, name: tg['name:fr'] || tg.name, lat, lng,
                ele: Number.isFinite(ele) ? ele : null, prom: Number.isFinite(prom) ? prom : null
            });
        });
        return out;
    }

    /* Panorama : requête autour d'un point (cache séparé) */
    async function around(lat, lng) {
        const p = { lat: +lat.toFixed(2), lng: +lng.toFixed(2) };
        const key = `poipano:${p.lat},${p.lng}`;
        const cached = await safe(() => db.get(key));
        if (cached && cached.items && Date.now() - cached.t < MAX_AGE) return cached.items;
        try {
            const items = parse(await post(query(p)));
            safe(() => db.set(key, { t: Date.now(), items }));
            return items;
        } catch (e) {
            if (cached && cached.items) return cached.items;
            throw e;
        }
    }

    /* ---------------- Cases ---------------- */
    const mem = new Map();            // 'ix:iy' -> items
    let chain = Promise.resolve();     // une requête Overpass à la fois (le serveur limite les requêtes simultanées)
    const cellKey = (ix, iy) => ix + ':' + iy;

    function cellsIn(s, w, n, e) {
        const out = [];
        const ix0 = Math.floor(w / CELL), ix1 = Math.floor(e / CELL), iy0 = Math.floor(s / CELL), iy1 = Math.floor(n / CELL);
        for (let ix = ix0; ix <= ix1; ix++) for (let iy = iy0; iy <= iy1; iy++) out.push({ ix, iy, key: cellKey(ix, iy) });
        return out;
    }

    async function fetchBatch(list) {
        // Un seul rectangle couvrant les cases manquantes, puis répartition des résultats par case
        const ixs = list.map((c) => c.ix), iys = list.map((c) => c.iy);
        const w = Math.min(...ixs) * CELL, e = (Math.max(...ixs) + 1) * CELL;
        const s = Math.min(...iys) * CELL, n = (Math.max(...iys) + 1) * CELL;
        const f = (v) => v.toFixed(4);
        const items = parse(await post(query(`(${f(s)},${f(w)},${f(n)},${f(e)})`)));
        const per = new Map();
        for (let ix = Math.min(...ixs); ix <= Math.max(...ixs); ix++) for (let iy = Math.min(...iys); iy <= Math.max(...iys); iy++) per.set(cellKey(ix, iy), []);
        items.forEach((p) => {
            const k = cellKey(Math.floor(p.lng / CELL), Math.floor(p.lat / CELL));
            if (per.has(k)) per.get(k).push(p);
        });
        const t = Date.now();
        per.forEach((arr, k) => {
            mem.set(k, arr);
            safe(() => db.set('poic:' + k, { t, items: arr }));
        });
    }

    /* Charge (si besoin) les cases couvrant la zone, puis rend les points de la zone.
       Les cases les plus proches du centre passent en premier ; au-delà de 36 cases, le reste attend un prochain appel. */
    async function ensure(s, w, n, e) {
        const all = cellsIn(s, w, n, e);
        const missing = [];
        for (const c of all) {
            if (mem.has(c.key)) continue;
            const cached = await safe(() => db.get('poic:' + c.key));
            if (cached && cached.items && Date.now() - cached.t < MAX_AGE) { mem.set(c.key, cached.items); continue; }
            missing.push(Object.assign(c, { stale: cached && cached.items }));
        }
        if (missing.length) {
            const cy = (s + n) / 2 / CELL, cx = (w + e) / 2 / CELL;
            missing.sort((a, b) => Math.hypot(a.ix + 0.5 - cx, a.iy + 0.5 - cy) - Math.hypot(b.ix + 0.5 - cx, b.iy + 0.5 - cy));
            const batch = missing.slice(0, MAX_BATCH_CELLS);
            const job = chain.then(() => {
                const still = batch.filter((c) => !mem.has(c.key));
                return still.length ? fetchBatch(still) : null;
            });
            chain = job.catch(() => {});
            try { await job; } catch (err) {
                // Hors-ligne ou serveur occupé : on se contente des vieilles données s'il y en a
                batch.forEach((c) => { if (c.stale && !mem.has(c.key)) mem.set(c.key, c.stale); });
                if (!batch.some((c) => mem.has(c.key))) throw err;
            }
        }
        return itemsIn(s, w, n, e);
    }

    function itemsIn(s, w, n, e) {
        const out = [];
        cellsIn(s, w, n, e).forEach((c) => {
            const arr = mem.get(c.key);
            if (arr) arr.forEach((p) => { if (p.lat >= s && p.lat <= n && p.lng >= w && p.lng <= e) out.push(p); });
        });
        return out;
    }

    // Priorité d'affichage quand les noms se chevauchent
    function priority(p, distKm) {
        const base = { peak: 300, hut: 270, pass: 255, lake: 205 }[p.cat];
        let sc = base + (p.ele || 0) / 10 + (p.prom ? Math.min(p.prom, 1500) / 6 : 0);
        if (distKm != null) sc -= distKm * (p.cat === 'peak' ? 1.2 : 5);
        return sc;
    }

    /* =================================================================
       COUCHE 2D (Leaflet), en option dans le sélecteur de fonds
       ================================================================= */
    const layer2d = L.layerGroup();
    const markers2d = new Map();
    let timer2d = 0, hintShown = false, loading2d = 0;

    function el2d(p) {
        const sub = p.ele != null && p.cat !== 'lake' ? `<small>${Math.round(p.ele)} m</small>` : '';
        const safeName = p.name.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        return `<div class="poi2d cat-${p.cat}" style="--cat:${CATS[p.cat].color}"><span class="poi2d-dot"></span><span class="poi2d-box">${SVG(CATS[p.cat].icon, 'poi2d-ico')}<b>${safeName}</b>${sub}</span></div>`;
    }

    function render2d(items) {
        if (!map.hasLayer(layer2d)) return;
        const size = map.getSize();
        const wanted = [];
        for (const p of items) {
            if (!cats[p.cat]) continue;
            const pt = map.latLngToContainerPoint([p.lat, p.lng]);
            if (pt.x < -40 || pt.y < -10 || pt.x > size.x + 40 || pt.y > size.y + 30) continue;
            wanted.push({ p, pt, s: priority(p) });
        }
        wanted.sort((a, b) => b.s - a.s);
        const boxes = [], keep = new Set();
        for (const w of wanted) {
            if (keep.size >= 70) break;
            const len = w.p.name.length + (w.p.ele != null ? 7 : 0);
            const bw = Math.min(200, len * 6.4 + 30), bh = 24;
            const box = { x1: w.pt.x - bw / 2, x2: w.pt.x + bw / 2, y1: w.pt.y - bh - 6, y2: w.pt.y + 4 };
            if (box.x1 < 2 || box.x2 > size.x - 2 || box.y1 < 2) continue;      // pas d'étiquette coupée au bord
            if (boxes.some((b) => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1)) continue;
            boxes.push(box);
            keep.add(w.p.id);
            if (!markers2d.has(w.p.id)) {
                const m = L.marker([w.p.lat, w.p.lng], {
                    icon: L.divIcon({ className: 'poi2d-wrap', html: el2d(w.p), iconSize: [0, 0], iconAnchor: [0, 0] }),
                    keyboard: false, zIndexOffset: Math.round(w.s)
                });
                m.bindPopup(() => {
                    const d = document.createElement('div');
                    const b = document.createElement('strong'); b.textContent = w.p.name; d.appendChild(b);
                    const info = document.createElement('div');
                    info.textContent = CATS[w.p.cat].label.replace(/s$/, '') + (w.p.ele != null ? ' · ' + Math.round(w.p.ele) + ' m' : '');
                    d.appendChild(info);
                    return d;
                });
                markers2d.set(w.p.id, m);
                layer2d.addLayer(m);
            }
        }
        markers2d.forEach((m, id) => { if (!keep.has(id)) { layer2d.removeLayer(m); markers2d.delete(id); } });
    }

    function clear2d() {
        layer2d.clearLayers();
        markers2d.clear();
    }

    async function refresh2d() {
        if (!map.hasLayer(layer2d)) return;
        if (map.getZoom() < MIN_ZOOM_2D) {
            clear2d();
            if (!hintShown) { hintShown = true; toast('Zoome pour voir les sommets, cols, lacs et refuges.'); }
            return;
        }
        const b = map.getBounds().pad(0.15);
        const area = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
        render2d(itemsIn(...area));                     // ce qu'on a déjà, tout de suite
        const id = ++loading2d;
        try {
            const items = await ensure(...area);
            if (id === loading2d) render2d(items);
        } catch (e) {
            console.warn('Sommets 2D', e);
            if (id === loading2d) toast('Sommets indisponibles pour l\'instant (OpenStreetMap ne répond pas).', 4000);
        }
    }

    map.on('moveend zoomend', () => {
        if (!map.hasLayer(layer2d)) return;
        clearTimeout(timer2d);
        timer2d = setTimeout(refresh2d, 300);
    });
    map.on('overlayadd', (e) => { if (e.layer === layer2d) { store.set('poi2d', true); refresh2d(); } });
    map.on('overlayremove', (e) => { if (e.layer === layer2d) { store.set('poi2d', false); clear2d(); } });
    document.addEventListener('mr:poicats', () => { if (map.hasLayer(layer2d)) { clear2d(); refresh2d(); } });
    if (window.layersControl) layersControl.addOverlay(layer2d, 'Sommets, cols, lacs, refuges');
    if (store.get('poi2d', false)) { layer2d.addTo(map); setTimeout(refresh2d, 500); }

    window.POI = { CATS, SVG, cats, setCat, ensure, itemsIn, around, priority, PANO_RADIUS, layer2d };
})();
