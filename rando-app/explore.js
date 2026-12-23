/* =====================================================================
   PAGE « EXPLORER » : sentiers et aménagements cyclables (BD TOPO, IGN)
   Chargé APRÈS app.js : réutilise map, $, store, toast, openPanel, displayTrack...
   Principe : la carte est découpée en cases de 0,05° ; chaque case est
   demandée au WFS de la Géoplateforme avec le filtre BD TOPO, puis
   gardée en mémoire (et en cache par le service worker pour le hors-ligne).
   ===================================================================== */
(function () {
    'use strict';

    /* ---------- Réglages ---------- */
    const MIN_ZOOM = 13;            // en dessous, on n'affiche/charge rien (trop de données)
    const CELL = 0.05;              // taille d'une case en degrés (~4 x 5,5 km)
    const MAX_CELLS_IN_VIEW = 16;   // sécurité si l'écran couvre trop de cases
    const KEEP_CELLS = 80;          // cases gardées en mémoire (les plus lointaines sont oubliées)
    const MAX_FEATURES = 5000;      // plafond du serveur par requête
    const PARALLEL = 3;             // requêtes simultanées
    const RETRY_AFTER_MS = 20000;   // on ne réessaie pas une case en échec avant ce délai

    const WFS_URL = 'https://data.geopf.fr/wfs';
    const WFS_TYPE = 'BDTOPO_V3:troncon_de_route';
    // Si le serveur refuse cette liste (champ inconnu), on redemande sans restriction
    const WFS_PROPS = [
        'geometrie', 'cleabs', 'nature', 'nom_1_gauche', 'nom_1_droite', 'itineraire_vert',
        'liens_vers_itineraire_autre', 'amenagement_cyclable_gauche', 'amenagement_cyclable_droit'
    ].join(',');
    const WFS_ATTR_FILTER =
        "(nature IN ('Chemin','Sentier','Route empierrée','Escalier','Piste cyclable')" +
        " OR itineraire_vert = TRUE" +
        " OR liens_vers_itineraire_autre IS NOT NULL" +
        " OR amenagement_cyclable_gauche IS NOT NULL" +
        " OR amenagement_cyclable_droit IS NOT NULL)";

    const TRAIL_NATURES = ['Sentier', 'Chemin', 'Route empierrée', 'Escalier'];
    const ATTRIBUTION = 'BD TOPO&reg; &copy; <a href="https://geoservices.ign.fr">IGN</a>';

    /* ---------- Styles ---------- */
    const NATURE_STYLE = {
        'Sentier':         { color: '#e8590c', weight: 3, dashArray: '6 6' },
        'Chemin':          { color: '#b5651d', weight: 3, dashArray: '10 6' },
        'Route empierrée': { color: '#8a7355', weight: 3 },
        'Escalier':        { color: '#7048e8', weight: 3, dashArray: '2 4' },
        'Piste cyclable':  { color: '#2b8a3e', weight: 4 }
    };
    const CYCLE_ROAD_STYLE = { color: '#1c7ed6', weight: 3, opacity: 0.9 };
    const ROUTE_STYLE = { color: '#5c940d', weight: 3 };
    const HALO_STYLE = { color: '#fcc419', weight: 10, opacity: 0.45, lineCap: 'round' };

    /* ---------- État ---------- */
    // Le ski de randonnée a quitté Explorer : il est dans l'onglet « Itinéraires » (Camptocamp)
    const filters = Object.assign({ trail: true, cycle: true, route: true }, store.get('exploreFilters', {}));
    delete filters.ski;
    let page = 'trace';
    const group = L.layerGroup();
    const renderer = L.canvas({ padding: 0.3, tolerance: 8 });   // canvas : fluide avec des milliers de tronçons
    const cells = new Map();      // "ix:iy" -> { ix, iy, features, swapped, ids, layer, count, truncated }
    const owners = new Map();     // identifiant de tronçon -> case propriétaire (évite les doublons entre cases)
    const pending = new Set();
    const failedAt = new Map();
    const queue = [];
    let active = 0;
    let lastErrorToast = 0;
    let truncatedWarned = false;
    let refreshTimer = null;

    const tabs = Array.from(document.querySelectorAll('.tab'));

    /* ---------- Classification d'un tronçon ---------- */
    function analyse(p) {
        const piste = p.nature === 'Piste cyclable';
        const amen = !!(p.amenagement_cyclable_gauche || p.amenagement_cyclable_droit);
        return {
            trail: TRAIL_NATURES.includes(p.nature),
            cycle: piste || amen,
            route: p.itineraire_vert === true || !!p.liens_vers_itineraire_autre
        };
    }

    function isShown(a) {
        return (a.trail && filters.trail) || (a.cycle && filters.cycle) || (a.route && filters.route);
    }

    function styleOf(feature) {
        const p = feature.properties || {};
        if (NATURE_STYLE[p.nature]) return NATURE_STYLE[p.nature];
        if (analyse(p).cycle) return CYCLE_ROAD_STYLE;
        return ROUTE_STYLE;
    }

    function popupFor(p) {
        const box = document.createElement('div');
        const add = (text, bold) => {
            const el = document.createElement(bold ? 'strong' : 'div');
            el.textContent = text;
            box.appendChild(el);
        };
        add(p.nature || 'Tronçon', true);
        const name = p.nom_1_gauche || p.nom_1_droite;
        if (name) add(name);
        if (p.itineraire_vert === true) add('Itinéraire vert');
        else if (p.liens_vers_itineraire_autre) add('Fait partie d\'un itinéraire balisé');
        const amen = [p.amenagement_cyclable_gauche, p.amenagement_cyclable_droit]
            .filter((v, i, a) => v && a.indexOf(v) === i);
        if (amen.length) add('Aménagement cyclable : ' + amen.join(' / '));
        return box;
    }

    /* ---------- Requêtes WFS ---------- */
    function buildUrl(ix, iy, withProps) {
        const w = ix * CELL, s = iy * CELL, e = w + CELL, n = s + CELL;
        const f = (v) => v.toFixed(5);
        // GeoServer attend « lat lon » pour EPSG:4326 dans les filtres CQL
        const ring = [[s, w], [s, e], [n, e], [n, w], [s, w]].map(([lat, lon]) => f(lat) + ' ' + f(lon)).join(',');
        const params = new URLSearchParams({
            service: 'WFS',
            request: 'GetFeature',
            typeName: WFS_TYPE,
            outputFormat: 'application/json',
            srsName: 'EPSG:4326',
            count: String(MAX_FEATURES),
            cql_filter: 'INTERSECTS(geometrie,POLYGON((' + ring + '))) AND ' + WFS_ATTR_FILTER
        });
        if (withProps) params.set('propertyName', WFS_PROPS);
        return WFS_URL + '?' + params.toString();
    }

    async function fetchCell(ix, iy) {
        const get = async (withProps) => {
            const res = await Offline.fetchData('data', buildUrl(ix, iy, withProps));
            if (!res.ok) throw Object.assign(new Error('WFS ' + res.status), { status: res.status });
            try { return JSON.parse(await res.text()); } catch { throw Object.assign(new Error('Réponse WFS invalide'), { status: 400 }); }
        };
        try { return await get(true); }
        catch (err) {
            if (err.status !== 400) throw err;
            return get(false);
        }
    }

    // Selon la version du serveur, les coordonnées GeoJSON sortent en lon,lat ou lat,lon : on détecte
    function firstCoord(features) {
        for (const f of features) {
            if (!f.geometry) continue;
            let c = f.geometry.coordinates;
            while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
            if (Array.isArray(c) && typeof c[0] === 'number') return c;
        }
        return null;
    }

    /* ---------- Cases : stockage, affichage, oubli ---------- */
    function cellKey(ix, iy) { return ix + ':' + iy; }

    function cellCenter(c) { return L.latLng((c.iy + 0.5) * CELL, (c.ix + 0.5) * CELL); }

    function renderCell(cell) {
        if (cell.layer) { group.removeLayer(cell.layer); cell.layer = null; }
        const shown = [], halos = [];
        for (const f of cell.features) {
            const a = analyse(f.properties || {});
            if (!isShown(a)) continue;
            shown.push(f);
            if (a.route) halos.push(f);
        }
        cell.count = shown.length;
        const common = {
            renderer,
            coordsToLatLng: cell.swapped ? (c) => L.latLng(c[0], c[1]) : (c) => L.latLng(c[1], c[0])
        };
        const parts = [];
        if (halos.length) {
            parts.push(L.geoJSON(halos, Object.assign({ style: () => HALO_STYLE, interactive: false }, common)));
        }
        if (shown.length) {
            parts.push(L.geoJSON(shown, Object.assign({
                style: styleOf,
                onEachFeature: (f, layer) => layer.bindPopup(() => popupFor(f.properties || {}))
            }, common)));
        }
        cell.layer = L.layerGroup(parts);
        group.addLayer(cell.layer);
    }

    function storeCell(job, json) {
        const all = json.features || [];
        const centerLat = (job.iy + 0.5) * CELL, centerLon = (job.ix + 0.5) * CELL;
        const c = firstCoord(all);
        const swapped = !!c && (Math.abs(c[0] - centerLat) + Math.abs(c[1] - centerLon) <
                                Math.abs(c[0] - centerLon) + Math.abs(c[1] - centerLat));

        const feats = [], ids = [], skipped = [];
        for (const f of all) {
            const id = f.id != null ? f.id : (f.properties && f.properties.cleabs);
            if (id != null) {
                const owner = owners.get(id);
                if (owner && cells.has(owner)) { skipped.push(f); continue; }   // déjà affiché par une case voisine
                owners.set(id, job.key);
                ids.push(id);
            }
            feats.push(f);
        }

        const cell = { ix: job.ix, iy: job.iy, features: feats, skipped, swapped, ids, layer: null, count: 0, truncated: all.length >= MAX_FEATURES };
        cells.set(job.key, cell);
        renderCell(cell);

        if (cell.truncated && !truncatedWarned) {
            truncatedWarned = true;
            toast('Zone très dense : des tracés peuvent manquer. Zoome pour tout voir.', 5000);
        }
    }

    function removeCell(key) {
        const cell = cells.get(key);
        if (!cell) return;
        if (cell.layer) group.removeLayer(cell.layer);
        cell.ids.forEach((id) => { if (owners.get(id) === key) owners.delete(id); });
        cells.delete(key);
        // Une voisine qui avait ignoré un de ces tronçons le reprend à son compte
        cells.forEach((other, otherKey) => {
            let changed = false;
            other.skipped = other.skipped.filter((f) => {
                const id = f.id != null ? f.id : f.properties.cleabs;
                if (owners.has(id)) return true;
                owners.set(id, otherKey);
                other.ids.push(id);
                other.features.push(f);
                changed = true;
                return false;
            });
            if (changed) renderCell(other);
        });
    }

    function evictFarCells() {
        if (cells.size <= KEEP_CELLS) return;
        const center = map.getCenter();
        const sorted = Array.from(cells.entries())
            .map(([k, c]) => [k, center.distanceTo(cellCenter(c))])
            .sort((a, b) => b[1] - a[1]);
        while (cells.size > KEEP_CELLS && sorted.length) removeCell(sorted.shift()[0]);
    }

    /* ---------- Chargement des cases visibles ---------- */
    function wantedBounds(pad) { return map.getBounds().pad(pad); }

    function cellInBounds(job, bounds) {
        const cb = L.latLngBounds([job.iy * CELL, job.ix * CELL], [(job.iy + 1) * CELL, (job.ix + 1) * CELL]);
        return bounds.intersects(cb);
    }

    async function loadJob(job) {
        try {
            const json = await fetchCell(job.ix, job.iy);
            storeCell(job, json);
            evictFarCells();
        } catch (err) {
            console.warn('Explorer : case', job.key, err);
            failedAt.set(job.key, Date.now());
            if (Date.now() - lastErrorToast > 15000) {
                lastErrorToast = Date.now();
                toast('Sentiers indisponibles (hors-ligne ou serveur IGN injoignable).', 5000);
            }
        }
    }

    function pump() {
        while (active < PARALLEL && queue.length) {
            const job = queue.shift();
            // L'utilisateur a bougé : on abandonne les cases devenues lointaines
            if (page !== 'explore' || !cellInBounds(job, wantedBounds(0.5))) { pending.delete(job.key); continue; }
            active++;
            loadJob(job).finally(() => {
                active--;
                pending.delete(job.key);
                pump();
                updateInfo();
            });
        }
    }

    function refresh() {
        if (page !== 'explore' || map.getZoom() < MIN_ZOOM) { updateInfo(); return; }
        const b = wantedBounds(0.2);
        const ix0 = Math.floor(b.getWest() / CELL), ix1 = Math.floor(b.getEast() / CELL);
        const iy0 = Math.floor(b.getSouth() / CELL), iy1 = Math.floor(b.getNorth() / CELL);
        if ((ix1 - ix0 + 1) * (iy1 - iy0 + 1) > MAX_CELLS_IN_VIEW) { updateInfo(); return; }

        const center = map.getCenter();
        const jobs = [];
        for (let ix = ix0; ix <= ix1; ix++) {
            for (let iy = iy0; iy <= iy1; iy++) {
                const key = cellKey(ix, iy);
                if (cells.has(key) || pending.has(key)) continue;
                if (failedAt.has(key) && Date.now() - failedAt.get(key) < RETRY_AFTER_MS) continue;
                jobs.push({ ix, iy, key, d: center.distanceTo(cellCenter({ ix, iy })) });
            }
        }
        jobs.sort((a, b) => a.d - b.d);              // d'abord ce qui est au centre de l'écran
        jobs.forEach((j) => { pending.add(j.key); queue.push(j); });
        pump();
        updateInfo();
    }

    function updateInfo() {
        const el = $('explore-info-text');
        if (!el) return;
        if (map.getZoom() < MIN_ZOOM) { el.textContent = 'Zoome pour voir les sentiers'; return; }
        if (pending.size) { el.textContent = 'Chargement…'; return; }
        let n = 0;
        cells.forEach((c) => { n += c.count || 0; });
        el.textContent = n ? n + ' tronçons chargés' : 'Aucun sentier dans cette zone';
    }

    /* ---------- Filtres (puces) ---------- */
    document.querySelectorAll('.chip[data-filter]').forEach((chip) => {
        const key = chip.dataset.filter;
        chip.setAttribute('aria-pressed', String(!!filters[key]));
        chip.addEventListener('click', () => {
            filters[key] = !filters[key];
            chip.setAttribute('aria-pressed', String(filters[key]));
            store.set('exploreFilters', filters);
            cells.forEach(renderCell);
            updateInfo();
        });
    });

    $('legend-btn').addEventListener('click', () => openPanel('legend-panel'));

    /* ---------- Changement de page (barre d'onglets) ---------- */
    function setPage(next) {
        if (next === page) return;
        const prev = page;
        page = next;
        document.body.dataset.page = next;
        tabs.forEach((t) => {
            const on = t.dataset.page === next;
            t.classList.toggle('active', on);
            t.setAttribute('aria-selected', String(on));
        });
        document.dispatchEvent(new CustomEvent('mr:page', { detail: next }));
        if (next !== 'explore' && prev !== 'explore') { updateInfo(); return; }
        if (next === 'explore') {
            // Pas de trace GPX sur la page Explorer
            map.removeLayer(trackLayer);
            if (profileMarker) { map.removeLayer(profileMarker); profileMarker = null; }
            group.addTo(map);
            map.attributionControl.addAttribution(ATTRIBUTION);
            refresh();
        } else {
            trackLayer.addTo(map);
            map.removeLayer(group);
            map.attributionControl.removeAttribution(ATTRIBUTION);
            map.closePopup();
        }
        updateInfo();
    }

    /* ---------- Accès pour la vue 3D (view3d.js) ---------- */
    const KIND = { 'Sentier': 'sentier', 'Chemin': 'chemin', 'Route empierrée': 'empierre', 'Escalier': 'escalier', 'Piste cyclable': 'piste' };

    // Charge les cases d'une zone (au plus 25, les plus proches du centre d'abord), même si la carte 2D est ailleurs
    async function loadArea(s, w, n, e) {
        const ix0 = Math.floor(w / CELL), ix1 = Math.floor(e / CELL), iy0 = Math.floor(s / CELL), iy1 = Math.floor(n / CELL);
        const cx = (w + e) / 2 / CELL, cy = (s + n) / 2 / CELL;
        const jobs = [];
        for (let ix = ix0; ix <= ix1; ix++) {
            for (let iy = iy0; iy <= iy1; iy++) {
                const key = cellKey(ix, iy);
                if (cells.has(key) || pending.has(key)) continue;
                if (failedAt.has(key) && Date.now() - failedAt.get(key) < RETRY_AFTER_MS) continue;
                jobs.push({ ix, iy, key, d: Math.hypot(ix + 0.5 - cx, iy + 0.5 - cy) });
            }
        }
        jobs.sort((a, b) => a.d - b.d);
        const todo = jobs.slice(0, 25);
        todo.forEach((j) => pending.add(j.key));
        let failed = 0;
        const worker = async () => {
            while (todo.length) {
                const job = todo.shift();
                try {
                    storeCell(job, await fetchCell(job.ix, job.iy));
                } catch (err) {
                    failed++;
                    failedAt.set(job.key, Date.now());
                } finally {
                    pending.delete(job.key);
                }
            }
        };
        await Promise.all([worker(), worker(), worker()]);
        updateInfo();
        return { failed };
    }

    // Tronçons chargés dans une zone, au format GeoJSON (lon, lat), selon les filtres d'Explorer
    function featuresIn(s, w, n, e) {
        const out = [];
        const fix = (c, swapped) => (swapped ? [c[1], c[0]] : [c[0], c[1]]);
        cells.forEach((cell) => {
            const cs = cell.iy * CELL, cw = cell.ix * CELL;
            if (cs > n || cs + CELL < s || cw > e || cw + CELL < w) return;
            for (const f of cell.features) {
                const p = f.properties || {};
                const a = analyse(p);
                if (!isShown(a) || !f.geometry) continue;
                const g = f.geometry;
                let coords;
                if (g.type === 'LineString') coords = [g.coordinates.map((c) => fix(c, cell.swapped))];
                else if (g.type === 'MultiLineString') coords = g.coordinates.map((l) => l.map((c) => fix(c, cell.swapped)));
                else continue;
                out.push({
                    type: 'Feature',
                    geometry: { type: 'MultiLineString', coordinates: coords },
                    properties: {
                        kind: KIND[p.nature] || (a.cycle ? 'cycleroad' : 'route'),
                        route: a.route, nature: p.nature || '', name: p.nom_1_gauche || p.nom_1_droite || '',
                        vert: p.itineraire_vert === true, balise: !!p.liens_vers_itineraire_autre,
                        amen: [p.amenagement_cyclable_gauche, p.amenagement_cyclable_droit].filter((v, i, arr) => v && arr.indexOf(v) === i).join(' / ')
                    }
                });
            }
        });
        return { type: 'FeatureCollection', features: out };
    }

    window.Explore = { loadArea, featuresIn, MIN_ZOOM, get page() { return page; } };

    tabs.forEach((t) => t.addEventListener('click', () => setPage(t.dataset.page)));
    window.setPage = setPage;

    map.on('moveend', () => {
        if (page !== 'explore') return;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refresh, 350);
        updateInfo();
    });

    // Charger une trace GPX ou afficher une sortie ramène sur la page « Ma trace »
    if (typeof displayTrack === 'function') {
        const originalDisplayTrack = displayTrack;
        window.displayTrack = function () {
            setPage('trace');
            return originalDisplayTrack.apply(this, arguments);
        };
    }

    // Pastille rouge sur l'onglet « Ma trace » quand un enregistrement tourne
    const traceTab = document.querySelector('.tab[data-page="trace"]');
    setInterval(() => {
        const recording = typeof rec !== 'undefined' && rec.active;
        traceTab.classList.toggle('rec', !!recording);
    }, 1000);

    document.body.dataset.page = 'trace';
    updateInfo();
})();