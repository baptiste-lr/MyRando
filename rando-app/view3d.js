/* =====================================================================
   MyRando : VUE 3D (V2.4 → V2.5)
   - Ouverte depuis Ma trace ou Explorer, avec ou sans trace, sur le fond choisi en 2D
   - Trace chargée posée sur le relief (MapLibre GL JS + relief Mapterhorn) et survol animé
   - Depuis Explorer : sentiers et chemins BD TOPO posés sur le relief (toucher = infos)
   - Sommets, cols, lacs et refuges (service commun poi.js), chargés au fil des déplacements
   - Panorama façon PeakVisor : vue à hauteur d'homme depuis un point
   La librairie (≈1 Mo) n'est chargée qu'à la première ouverture.
   La carte 2D (Leaflet) n'est pas touchée.
   ===================================================================== */
(() => {
    const DEM_URL = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';   // relief, encodage « terrarium », 512 px
    const DEM_MAX_ZOOM = 12;
    const DEM_CACHE = 'rando-dem-v1';
    const MAX_DEM_TILES = 600;
    const EXAGGERATION = 1.35;         // relief accentué en vue d'ensemble (les montagnes ressortent sur un écran de téléphone)
    const EYE_HEIGHT = 25;             // hauteur de l'œil au-dessus du relief en panorama (marge : le relief est lissé à ~30 m)
    const I3D = {
        panorama: '<path d="M2 18 8 9l4 5 3-4 7 8Z"/><circle cx="17" cy="6" r="2"/>',
        layers: '<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
        back: '<path d="M15 6l-6 6 6 6"/>',
        target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2" fill="currentColor"/>'
    };

    let ui = null;            // éléments de l'écran 3D
    let map3d = null;
    let libPromise = null;
    let protocolsReady = false;
    let currentTrack = null;
    let mode = 'overview';    // 'overview' | 'pick' | 'panorama'
    let ctx3d = null;         // { track, base, page } de l'ouverture en cours
    let savedCam = null;      // vue d'ensemble mémorisée avant un panorama (sans trace)
    const CATS = POI.CATS, SVG = POI.SVG, PANO_RADIUS = POI.PANO_RADIUS, cats = POI.cats;
    const TRAIL_KINDS = [      // mêmes couleurs que la page Explorer
        ['sentier', '#e8590c', [2, 2]], ['chemin', '#b5651d', [3.3, 2]], ['empierre', '#8a7355', null],
        ['escalier', '#7048e8', [0.7, 1.3]], ['piste', '#2b8a3e', null], ['cycleroad', '#1c7ed6', null], ['route', '#5c940d', null]
    ];
    const fmtKmShort = (m) => (m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: m < 10000 ? 1 : 0 }) + ' km';

    /* ---------------- Chargement de la librairie ---------------- */
    function loadLib() {
        if (window.maplibregl) return Promise.resolve();
        if (libPromise) return libPromise;
        libPromise = new Promise((resolve, reject) => {
            const css = document.createElement('link');
            css.rel = 'stylesheet'; css.href = 'lib/maplibre-gl.css';
            document.head.appendChild(css);
            const s = document.createElement('script');
            s.src = 'lib/maplibre-gl.js';
            s.onload = () => resolve();
            s.onerror = () => { libPromise = null; reject(new Error('Librairie 3D introuvable')); };
            document.head.appendChild(s);
        });
        return libPromise;
    }

    /* ---------------- Tuiles : nos caches d'abord, puis réseau ----------------
       Protocoles maison : mêmes caches que la carte 2D (zones hors-ligne incluses) et repli
       sur le module HTTP natif dans l'appli (comme pour la carte 2D). */
    let demCacheP = null;
    let demPuts = 0;
    const demCache = () => demCacheP || (demCacheP = Offline.open(DEM_CACHE));

    function setupProtocols() {
        if (protocolsReady) return;
        protocolsReady = true;
        maplibregl.addProtocol('mrtile', async (params) => {
            const [, , base, z, x, y] = params.url.split('/');   // mrtile://Base/z/x/y
            const c = { z: +z, x: +x, y: +y };
            const name = decodeURIComponent(base);
            const key = tileKey(name, c);
            let blob = memGet(key);
            if (!blob) {
                const hit = await tileStore.match(key);
                if (hit) blob = await hit.blob();
            }
            if (!blob) {
                const r = await fetchTile(tileFetchUrl(name, c));
                if (!r.blob) throw new Error('Tuile indisponible (' + r.status + ')');
                blob = r.blob;
            }
            return { data: await blob.arrayBuffer() };
        });
        maplibregl.addProtocol('mrdem', async (params) => {
            const [, , z, x, y] = params.url.split('/');            // mrdem://z/x/y
            const url = DEM_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y);
            try {
                const hit = await (await demCache()).match(url);
                if (hit) return { data: await hit.arrayBuffer() };
            } catch { /* pas de cache */ }
            const r = await fetchTile(url);
            if (!r.blob) throw new Error('Relief indisponible (' + r.status + ')');
            try {
                await (await demCache()).put(url, new Response(r.blob, { headers: { 'Content-Type': r.blob.type || 'image/webp' } }));
                if (++demPuts % 40 === 0) Offline.trim(DEM_CACHE, MAX_DEM_TILES).catch(() => {});
            } catch { /* quota */ }
            return { data: await r.blob.arrayBuffer() };
        });
    }

    /* ---------------- Écran ---------------- */
    function buildUi() {
        if (ui) return ui;
        const root = document.createElement('div');
        root.id = 'view3d';
        root.hidden = true;
        root.innerHTML = `
            <div id="v3d-map"></div>
            <div id="v3d-top">
                <button id="v3d-close" class="v3d-btn round" title="Fermer la vue 3D">${SVG(ICONS.x)}</button>
                <div id="v3d-title"></div>
                <button id="v3d-cats-btn" class="v3d-btn round" title="Sommets, cols, lacs, refuges">${SVG(I3D.layers)}</button>
            </div>
            <div id="v3d-cats" hidden></div>
            <div id="v3d-status" hidden></div>
            <div id="v3d-side">
                <button id="v3d-pano-btn" class="v3d-btn pill" title="Panorama depuis un point">${SVG(I3D.panorama)}<span>Panorama</span></button>
                <button id="v3d-reset-btn" class="v3d-btn round" title="Revoir tout le parcours">${SVG(I3D.target)}</button>
            </div>
            <div id="v3d-heading" hidden></div>
            <div id="v3d-bottom">
                <div id="v3d-progress" hidden>
                    <div class="v3d-prog-bar"><i></i></div>
                    <div class="v3d-prog-steps">
                        <span data-step="lib">Moteur 3D</span>
                        <span data-step="map">Relief et carte</span>
                        <span data-step="poi">Sommets</span>
                        <span data-step="trails" hidden>Sentiers</span>
                    </div>
                </div>
                <div id="v3d-fly">
                    <button id="v3d-play" class="v3d-btn round accent" title="Survol du parcours">${SVG(ICONS.play)}</button>
                    <div id="v3d-fly-mid">
                        <input id="v3d-slider" type="range" min="0" max="1000" step="1" value="0" aria-label="Position sur le parcours">
                        <div id="v3d-fly-info">Survol du parcours</div>
                    </div>
                    <button id="v3d-speed" class="v3d-btn round" title="Vitesse du survol">×1</button>
                </div>
                <div id="v3d-pano" hidden>
                    <button id="v3d-pano-exit" class="v3d-btn pill">${SVG(I3D.back)}<span>Vue d'ensemble</span></button>
                    <div id="v3d-pano-info"></div>
                    <button id="v3d-pano-move" class="v3d-btn pill">${SVG(I3D.target)}<span>Autre point</span></button>
                </div>
            </div>`;
        document.body.appendChild(root);
        const q = (id) => root.querySelector('#' + id);
        ui = {
            root, map: q('v3d-map'), title: q('v3d-title'), status: q('v3d-status'), cats: q('v3d-cats'),
            play: q('v3d-play'), slider: q('v3d-slider'), info: q('v3d-fly-info'), speed: q('v3d-speed'),
            fly: q('v3d-fly'), pano: q('v3d-pano'), panoInfo: q('v3d-pano-info'), heading: q('v3d-heading'),
            panoBtn: q('v3d-pano-btn'), side: q('v3d-side'), progress: q('v3d-progress')
        };
        // Filtres par catégorie
        Object.keys(CATS).forEach((k) => {
            const b = document.createElement('button');
            b.className = 'v3d-chip';
            b.style.setProperty('--cat', CATS[k].color);
            b.setAttribute('aria-pressed', String(!!cats[k]));
            b.innerHTML = `${SVG(CATS[k].icon)}<span>${CATS[k].label}</span>`;
            b.addEventListener('click', () => {
                POI.setCat(k, !cats[k]);
                b.setAttribute('aria-pressed', String(cats[k]));
                labels.refresh(true);
            });
            ui.cats.appendChild(b);
        });
        q('v3d-cats-btn').addEventListener('click', () => { ui.cats.hidden = !ui.cats.hidden; });
        q('v3d-close').addEventListener('click', close);
        q('v3d-reset-btn').addEventListener('click', () => { fly.pause(); overviewCamera(true); });
        ui.play.addEventListener('click', () => fly.toggle());
        ui.speed.addEventListener('click', () => fly.cycleSpeed());
        ui.slider.addEventListener('input', () => fly.seek(ui.slider.value / 1000));
        ui.panoBtn.addEventListener('click', () => (mode === 'pick' ? setMode('overview') : setMode('pick')));
        q('v3d-pano-exit').addEventListener('click', () => setMode('overview'));
        q('v3d-pano-move').addEventListener('click', () => setMode('pick'));
        return ui;
    }

    /* Progression du chargement : Moteur 3D → Relief et carte → Sommets */
    const progress = (() => {
        let steps = {}, hideTimer = 0, names = ['lib', 'map', 'poi'];
        function render() {
            if (!ui) return;
            let done = 0;
            names.forEach((n) => {
                const st = steps[n] || 'wait';
                const el = ui.progress.querySelector(`[data-step="${n}"]`);
                el.className = 'st-' + st;
                if (st === 'done' || st === 'fail') done += 1;
                else if (st === 'doing') done += 0.35;
            });
            ui.progress.querySelector('.v3d-prog-bar i').style.width = Math.round(done / names.length * 100) + '%';
            clearTimeout(hideTimer);
            if (names.every((n) => steps[n] === 'done' || steps[n] === 'fail')) {
                hideTimer = setTimeout(() => { ui.progress.hidden = true; updateBottom(); }, 900);
            } else { ui.progress.hidden = false; updateBottom(); }
        }
        return {
            start(withTrails) {
                steps = {};
                names = withTrails ? ['lib', 'map', 'poi', 'trails'] : ['lib', 'map', 'poi'];
                ui.progress.querySelector('[data-step="trails"]').hidden = !withTrails;
                render();
            },
            set(name, st) { steps[name] = st; render(); },
            hide() { clearTimeout(hideTimer); if (ui) { ui.progress.hidden = true; updateBottom(); } }
        };
    })();

    /* Zone d'une trace (+ ~3 km) : pour le préchargement */
    function trackArea(t) {
        const b = t.bounds, m = 0.03;
        return [b.getSouth() - m, b.getWest() - m, b.getNorth() + m, b.getEast() + m];
    }

    /* Préchargement : dès qu'une trace est affichée, on prépare la 3D en arrière-plan
       (moteur 3D + noms des sommets), pour que le bouton « 3D » s'ouvre plus vite. */
    let preloadTimer = 0;
    function preload(t) {
        clearTimeout(preloadTimer);
        if (t && (!t.pts || t.pts.length < 2)) return;
        preloadTimer = setTimeout(() => {
            const go = () => {
                loadLib().catch(() => {});
                if (navigator.onLine !== false && t) POI.ensure(...trackArea(t)).catch(() => {});
            };
            if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 });
            else go();
        }, 2500);
    }

    let statusTimer = 0;
    function status(msg, ms = 0) {
        if (!ui) return;
        clearTimeout(statusTimer);
        ui.status.textContent = msg || '';
        ui.status.hidden = !msg;
        if (msg && ms) statusTimer = setTimeout(() => { ui.status.hidden = true; }, ms);
    }

    /* ---------------- Ouverture / fermeture ---------------- */
    /* Ouverture depuis la carte 2D : même endroit, même fond ; trace seulement sur « Ma trace » */
    function openFromMap() {
        const page = document.body.dataset.page || 'trace';
        const c = map.getCenter();
        open({
            track: page === 'trace' && track && track.pts && track.pts.length > 1 ? track : null,
            base: BASES[currentBase] ? currentBase : 'OpenTopoMap',
            page,
            center: [c.lng, c.lat],
            zoom: Math.min(13.5, Math.max(9, map.getZoom() - 1.7)),   // MapLibre (tuiles 512) ≈ Leaflet - 1 ; un peu plus large : la 3D donne le contexte
            bearing: typeof map.getBearing === 'function' ? map.getBearing() : 0
        });
    }

    async function open(o) {
        buildUi();
        const ctx = ctx3d = o;
        currentTrack = o.track || null;
        ui.title.textContent = currentTrack ? (currentTrack.name || 'Parcours') : (o.page === 'explore' ? 'Explorer en 3D' : 'Vue 3D');
        ui.root.dataset.track = currentTrack ? '1' : '0';
        ui.root.dataset.page = o.page;
        ui.root.hidden = false;
        document.body.classList.add('v3d-open');
        status('');
        if (navigator.onLine === false) status('Hors-ligne : la vue 3D a besoin d\'internet pour le relief. Seules les zones déjà vues s\'afficheront.', 6000);
        progress.start(o.page === 'explore');
        progress.set('lib', window.maplibregl ? 'done' : 'doing');
        try {
            await loadLib();
        } catch (e) {
            progress.set('lib', 'fail');
            status('Impossible de charger la vue 3D.');
            return;
        }
        progress.set('lib', 'done');
        if (ui.root.hidden || ctx3d !== ctx) return;   // fermé pendant le chargement
        setupProtocols();
        try { createMap(o); } catch (e) {
            console.warn(e);
            progress.hide();
            status('La 3D n\'est pas disponible sur cet appareil (WebGL).');
        }
    }

    function close() {
        fly.dispose();
        endMarkers.forEach((m) => m.remove());
        endMarkers = [];
        labels.clear();
        pano.stop();
        if (map3d) { map3d.remove(); map3d = null; }
        progress.hide();
        mode = 'overview';
        ctx3d = null; currentTrack = null; savedCam = null;
        if (trailPopup) { trailPopup.remove(); trailPopup = null; }
        if (ui) { ui.root.hidden = true; ui.cats.hidden = true; }
        document.body.classList.remove('v3d-open');
        status('');
    }

    /* exclude : en panorama, on retire la trace autour de l'observateur (sinon, vue de si près,
       elle forme une énorme bande bleue au premier plan à cause de la perspective) */
    function traceGeoJSON(t, exclude) {
        let pts = t.pts;
        if (exclude) pts = pts.map((p, i) => (haversine(p.lat, p.lng, exclude.lat, exclude.lng) < 300 ? null : (i && pts[i - 1] && haversine(pts[i - 1].lat, pts[i - 1].lng, exclude.lat, exclude.lng) < 300 ? Object.assign({}, p, { gap: true }) : p))).filter(Boolean);
        return {
            type: 'Feature', properties: {},
            geometry: { type: 'MultiLineString', coordinates: segments(pts).filter((s) => s.length > 1).map((s) => s.map(([lat, lng]) => [lng, lat])) }
        };
    }
    function setTraceStyle(panorama) {
        if (!map3d || !currentTrack || !map3d.getLayer('trace-line')) return;
        map3d.getSource('trace').setData(traceGeoJSON(currentTrack, panorama ? pano.observer : null));
        map3d.setPaintProperty('trace-line', 'line-width', panorama ? 2.5 : ['interpolate', ['linear'], ['zoom'], 8, 2.5, 14, 5.5]);
        map3d.setPaintProperty('trace-casing', 'line-width', panorama ? 4.5 : ['interpolate', ['linear'], ['zoom'], 8, 4, 14, 9]);
    }

    function createMap(o) {
        const b = BASES[o.base];
        const t = o.track;
        const sources = {
            topo: {
                type: 'raster', tiles: ['mrtile://' + encodeURIComponent(o.base) + '/{z}/{x}/{y}'],
                tileSize: 256, maxzoom: b.nativeMax, attribution: b.attribution
            },
            dem: {
                type: 'raster-dem', tiles: ['mrdem://{z}/{x}/{y}'], tileSize: 512, maxzoom: DEM_MAX_ZOOM,
                encoding: 'terrarium', attribution: '© Mapterhorn'
            }
        };
        const layers = [
            { id: 'bg', type: 'background', paint: { 'background-color': '#dfe6dc' } },
            { id: 'topo', type: 'raster', source: 'topo', paint: { 'raster-fade-duration': 150 } }
        ];
        if (o.page === 'explore') {
            sources.trails = { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'BD TOPO® © IGN' };
            layers.push({ id: 'trails-halo', type: 'line', source: 'trails', filter: ['==', ['get', 'route'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fcc419', 'line-opacity': 0.5, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 5, 15, 11] } });
            TRAIL_KINDS.forEach(([kind, color, dash]) => {
                const l = {
                    id: 'trail-' + kind, type: 'line', source: 'trails', filter: ['==', ['get', 'kind'], kind],
                    layout: { 'line-join': 'round', 'line-cap': dash ? 'butt' : 'round' },
                    paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.6, 15, 3.6] }
                };
                if (dash) l.paint['line-dasharray'] = dash;
                layers.push(l);
            });
        }
        if (t) {
            sources.trace = { type: 'geojson', data: traceGeoJSON(t) };
            layers.push(
                { id: 'trace-casing', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4, 14, 9] } },
                { id: 'trace-line', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1c64f2', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 14, 5.5] } }
            );
        }
        map3d = new maplibregl.Map({
            container: ui.map,
            style: {
                version: 8, sources, layers,
                terrain: { source: 'dem', exaggeration: EXAGGERATION },
                sky: {
                    'sky-color': '#7fb0e6', 'horizon-color': '#dbe8f5', 'fog-color': '#e9eff5',
                    'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.25, 'atmosphere-blend': 0
                }
            },
            center: o.center, zoom: o.zoom, bearing: o.bearing || 0, pitch: 55,
            maxPitch: 95,
            attributionControl: { compact: true },
            fadeDuration: 150,
            canvasContextAttributes: { antialias: false }
        });
        map3d.touchZoomRotate.enable();
        let reliefFailed = false;
        map3d.on('error', (e) => {
            const msg = String(e && e.error && e.error.message || '');
            if (/Relief indisponible/.test(msg)) {
                reliefFailed = true;
                if (navigator.onLine !== false) status('Relief indisponible pour l\'instant (serveur ou réseau).', 5000);
            }
        });
        // Pas besoin d'attendre l'événement « load » (qui attend toutes les tuiles) : la vue est posée tout de suite
        progress.set('map', 'doing');
        if (t) {
            addEndpoints(t);
            fly.reset(t);
        }
        ui.fly.hidden = !t;
        updateBottom();
        loadArea(true);
        map3d.once('idle', () => progress.set('map', reliefFailed ? 'fail' : 'done'));
        map3d.on('click', (e) => {
            if (mode === 'pick') { pickPoint(e); return; }
            if (mode === 'overview' && o.page === 'explore') trailInfo(e);
        });
        map3d.on('dragstart', () => fly.pause());
        map3d.on('move', () => labels.schedule());
        map3d.on('moveend', () => { if (mode === 'overview') loadAreaSoon(); });
        map3d.on('idle', () => labels.refresh());
    }

    /* Bandeau du bas : masqué quand il n'a rien à montrer (sans trace, hors chargement et hors panorama) */
    function updateBottom() {
        if (!ui) return;
        const empty = ui.fly.hidden && ui.pano.hidden && ui.progress.hidden;
        ui.root.querySelector('#v3d-bottom').hidden = empty;
    }

    /* ---------------- Ce qui se charge au fil des déplacements ----------------
       Zone utile autour du centre de la vue (la 3D penchée montre jusqu'à l'horizon : on se limite au proche). */
    function viewArea(halfLat, halfLng) {
        const c = map3d.getCenter();
        const b = map3d.getBounds();
        return [
            Math.max(b.getSouth(), c.lat - halfLat), Math.max(b.getWest(), c.lng - halfLng),
            Math.min(b.getNorth(), c.lat + halfLat), Math.min(b.getEast(), c.lng + halfLng)
        ];
    }
    let areaTimer = 0, areaRun = 0;
    function loadAreaSoon() {
        clearTimeout(areaTimer);
        areaTimer = setTimeout(() => loadArea(false), 450);
    }
    async function loadArea(first) {
        if (!map3d || mode !== 'overview') return;
        const run = ++areaRun;
        const poiArea = viewArea(0.22, 0.3);
        labels.set(POI.itemsIn(...viewArea(0.3, 0.4)));           // ce qui est déjà en mémoire, tout de suite
        if (first) progress.set('poi', 'doing');
        const poiJob = POI.ensure(...poiArea)
            .then(() => {
                if (run !== areaRun || !map3d || mode !== 'overview') return;
                labels.set(POI.itemsIn(...viewArea(0.3, 0.4)));
                if (first) progress.set('poi', 'done');
            })
            .catch((e) => {
                console.warn(e);
                if (first) progress.set('poi', 'fail');
                status('Noms des sommets indisponibles (OpenStreetMap ne répond pas).', 5000);
            });
        if (ctx3d && ctx3d.page === 'explore' && window.Explore) {
            if (first) progress.set('trails', 'doing');
            const tArea = viewArea(0.09, 0.12);
            setTrails(tArea);                                       // ce qu'Explorer a déjà chargé
            try {
                const r = await Explore.loadArea(...tArea);
                if (run === areaRun && map3d) setTrails(tArea);
                if (first) progress.set('trails', r.failed ? 'fail' : 'done');
                if (r.failed && first) status('Certains sentiers n\'ont pas pu être chargés (serveur IGN).', 5000);
            } catch (e) {
                if (first) progress.set('trails', 'fail');
            }
        }
        await poiJob;
    }
    function setTrails(area) {
        if (!map3d || !map3d.getSource('trails')) return;
        // un peu plus large que la zone chargée : ce qui est déjà connu autour reste visible
        const [s, w, n, e] = area;
        map3d.getSource('trails').setData(Explore.featuresIn(s - 0.1, w - 0.14, n + 0.1, e + 0.14));
    }

    /* ---------------- Toucher un sentier (Explorer) ---------------- */
    let trailPopup = null;
    function trailInfo(e) {
        const layerIds = TRAIL_KINDS.map(([k]) => 'trail-' + k).filter((id) => map3d.getLayer(id));
        const box = [[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]];
        const f = map3d.queryRenderedFeatures(box, { layers: layerIds })[0];
        if (trailPopup) { trailPopup.remove(); trailPopup = null; }
        if (!f) return;
        const p = f.properties || {};
        const exag = (map3d.getTerrain() || {}).exaggeration || 1;
        const ll = e.lngLat;
        const h = map3d.queryTerrainElevation(ll);
        // Pente : direction du tronçon au plus près du point touché, relief lu à ±20 m de part et d'autre
        let slope = null;
        const lines = (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) || [];
        let best = null, bestD = Infinity;
        lines.forEach((l) => {
            for (let i = 0; i < l.length - 1; i++) {
                const mx = (l[i][0] + l[i + 1][0]) / 2, my = (l[i][1] + l[i + 1][1]) / 2;
                const d = (mx - ll.lng) ** 2 + (my - ll.lat) ** 2;
                if (d < bestD) { bestD = d; best = [l[i], l[i + 1]]; }
            }
        });
        if (best) {
            const len = haversine(best[0][1], best[0][0], best[1][1], best[1][0]);
            if (len > 0.5) {
                const ux = (best[1][0] - best[0][0]) / len, uy = (best[1][1] - best[0][1]) / len;   // degrés par mètre
                const a = map3d.queryTerrainElevation([ll.lng - ux * 20, ll.lat - uy * 20]);
                const b = map3d.queryTerrainElevation([ll.lng + ux * 20, ll.lat + uy * 20]);
                if (a != null && b != null) slope = Math.abs(b - a) / exag / 40 * 100;
            }
        }
        const box2 = document.createElement('div');
        box2.className = 'v3d-trail-pop';
        const add = (text, cls) => { const el = document.createElement('div'); if (cls) el.className = cls; el.textContent = text; box2.appendChild(el); };
        add(p.nature || 'Tronçon', 'v3d-trail-title');
        if (p.name) add(p.name);
        if (p.vert === true || p.vert === 'true') add('Itinéraire vert');
        else if (p.balise === true || p.balise === 'true') add('Fait partie d\'un itinéraire balisé');
        if (p.amen) add('Aménagement cyclable : ' + p.amen);
        const facts = [];
        if (h != null) facts.push('Altitude ≈ ' + Math.round(h / exag) + ' m');
        if (slope != null) facts.push('pente ≈ ' + Math.round(slope) + ' %');
        if (facts.length) add(facts.join(' · '), 'v3d-trail-facts');
        trailPopup = new maplibregl.Popup({ closeButton: true, maxWidth: '240px', offset: 10 }).setLngLat(ll).setDOMContent(box2).addTo(map3d);
    }

    function overviewCamera(animate) {
        if (!map3d) return;
        if (!currentTrack) {
            if (savedCam) map3d[animate ? 'flyTo' : 'jumpTo'](Object.assign(animate ? { duration: 1200, essential: true } : {}, savedCam));
            return;
        }
        const tb = currentTrack.bounds;
        const cam = map3d.cameraForBounds([[tb.getWest(), tb.getSouth()], [tb.getEast(), tb.getNorth()]], { padding: { top: 90, bottom: 150, left: 40, right: 40 }, bearing: -15, pitch: 55 });
        if (!cam) return;
        cam.pitch = 55; cam.bearing = -15;
        if (animate) map3d.flyTo(Object.assign({ duration: 1400, essential: true }, cam));
        else map3d.jumpTo(cam);
    }

    function dot(cls) {
        const el = document.createElement('div');
        el.className = 'v3d-dot ' + cls;
        return el;
    }
    let endMarkers = [];
    function addEndpoints(t) {
        endMarkers.forEach((m) => m.remove());
        const a = t.pts[0], z = t.pts[t.pts.length - 1];
        endMarkers = [
            new maplibregl.Marker({ element: dot('end') }).setLngLat([z.lng, z.lat]).addTo(map3d),
            new maplibregl.Marker({ element: dot('start') }).setLngLat([a.lng, a.lat]).addTo(map3d)
        ];
    }

    /* ---------------- Géométrie le long de la trace ---------------- */
    function pointAt(t, d) {
        const cum = t.cum, n = cum.length;
        if (d <= 0) return { lat: t.pts[0].lat, lng: t.pts[0].lng, ele: t.pts[0].ele, i: 0 };
        if (d >= t.total) { const p = t.pts[n - 1]; return { lat: p.lat, lng: p.lng, ele: p.ele, i: n - 1 }; }
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
        const a = t.pts[lo], b = t.pts[hi];
        const seg = cum[hi] - cum[lo];
        const f = seg > 0 ? (d - cum[lo]) / seg : 0;
        const ele = (a.ele != null && b.ele != null) ? a.ele + (b.ele - a.ele) * f : (a.ele != null ? a.ele : b.ele);
        return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, ele, i: lo };
    }
    function bearingTo(a, b) {
        const r = Math.PI / 180;
        const y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r);
        const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
        return (Math.atan2(y, x) / r + 360) % 360;
    }
    const angleDiff = (a, b) => ((a - b + 540) % 360) - 180;

    /* ---------------- Survol animé ---------------- */
    const fly = (() => {
        let t = null, d = 0, playing = false, raf = 0, last = 0, bearing = null, speedIdx = 0;
        const SPEEDS = [1, 2, 4, 0.5];
        let marker = null;
        const baseSpeed = () => {   // mètres par seconde de survol à ×1
            const dur = Math.min(150, Math.max(30, t.total / 1000 * 3));
            return t.total / dur;
        };
        function reset(track) {
            t = track; d = 0; bearing = null;
            if (marker) marker.remove();
            const el = document.createElement('div');
            el.className = 'v3d-me';
            marker = new maplibregl.Marker({ element: el }).setLngLat([t.pts[0].lng, t.pts[0].lat]).addTo(map3d);
            ui.slider.value = 0;
            info();
            setPlayIcon();
        }
        function info() {
            if (!t) return;
            const p = pointAt(t, d);
            ui.info.textContent = `${fmtKmShort(d)} / ${fmtKmShort(t.total)}` + (p.ele != null ? ` · ${Math.round(p.ele)} m` : '');
        }
        function setPlayIcon() {
            ui.play.innerHTML = SVG(playing ? ICONS.pause : ICONS.play);
            ui.play.title = playing ? 'Pause' : 'Survol du parcours';
        }
        function camera(dt) {
            const p = pointAt(t, d);
            const look = Math.min(1500, Math.max(300, t.total * 0.03));
            const ahead = pointAt(t, Math.min(t.total, d + look));
            const behind = d + look > t.total ? pointAt(t, Math.max(0, t.total - look)) : null;
            let target = behind ? bearingTo(behind, ahead) : bearingTo(p, ahead);
            if (bearing === null || !dt) bearing = target;
            else bearing = (bearing + angleDiff(target, bearing) * (1 - Math.exp(-dt * 1.6)) + 360) % 360;
            marker.setLngLat([p.lng, p.lat]);
            const zoom = playing ? map3d.getZoom() : Math.max(map3d.getZoom(), 13);
            map3d.jumpTo({ center: [p.lng, p.lat], bearing, pitch: 62, zoom: Math.min(15.5, Math.max(11.5, zoom)) });
        }
        function frame(now) {
            raf = 0;
            if (!playing || !map3d) return;
            const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
            last = now;
            d = Math.min(t.total, d + dt * baseSpeed() * SPEEDS[speedIdx]);
            camera(dt);
            ui.slider.value = Math.round(d / t.total * 1000);
            info();
            if (d >= t.total) { playing = false; setPlayIcon(); return; }
            raf = requestAnimationFrame(frame);
        }
        function play() {
            if (!t || !map3d) return;
            if (mode !== 'overview') setMode('overview');
            if (d >= t.total) d = 0;
            if (!playing) { map3d.stop(); map3d.jumpTo({ zoom: 13.6 }); bearing = null; }
            playing = true; last = 0;
            setPlayIcon();
            if (!raf) raf = requestAnimationFrame(frame);
        }
        function pause() {
            playing = false;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            if (ui) setPlayIcon();
        }
        return {
            reset, play, pause,
            toggle() { playing ? pause() : play(); },
            cycleSpeed() { speedIdx = (speedIdx + 1) % SPEEDS.length; ui.speed.textContent = '×' + String(SPEEDS[speedIdx]).replace('.', ','); },
            seek(f) {
                if (!t || !map3d) return;
                if (mode !== 'overview') setMode('overview');
                d = f * t.total;
                bearing = null;
                camera(0);
                info();
            },
            get playing() { return playing; },
            dispose() { pause(); if (marker) marker.remove(); marker = null; t = null; },
            showMarker(on) { if (marker) marker.getElement().style.display = on ? '' : 'none'; }
        };
    })();

    /* ---------------- Étiquettes : tri, anti-chevauchement, affichage ---------------- */
    const labels = (() => {
        let pois = [];
        const markers = new Map();       // id -> { marker, el }
        let raf = 0, lastRun = 0;
        let ctx = null;                  // panorama : { obs, eye }
        const vis = new Map();           // panorama : id -> true/false (ligne de vue)

        const priority = POI.priority;

        function elFor(p) {
            const el = document.createElement('div');
            el.className = 'v3d-label cat-' + p.cat;
            el.style.setProperty('--cat', CATS[p.cat].color);
            el.innerHTML = `<div class="v3d-label-box">${SVG(CATS[p.cat].icon, 'v3d-label-ico')}<div class="v3d-label-txt"><b></b><small></small></div></div><div class="v3d-label-stem"></div>`;
            el.querySelector('b').textContent = p.name;
            return el;
        }

        function subtitle(p, distM) {
            const parts = [];
            if (p.ele != null) parts.push(Math.round(p.ele) + ' m');
            if (distM != null) parts.push(fmtKmShort(distM));
            return parts.join(' · ');
        }

        function show(p, distM, stem) {
            let m = markers.get(p.id);
            if (!m) {
                const el = elFor(p);
                const marker = new maplibregl.Marker({ element: el, anchor: 'bottom', opacityWhenCovered: ctx ? '1' : '0.35' })
                    .setLngLat([p.lng, p.lat]).addTo(map3d);
                m = { marker, el };
                markers.set(p.id, m);
            }
            m.el.querySelector('small').textContent = subtitle(p, distM);
            m.el.querySelector('.v3d-label-stem').style.height = stem + 'px';
            return m;
        }

        function clearMarkers() {
            markers.forEach((m) => m.marker.remove());
            markers.clear();
        }

        function refresh(force) {
            if (!map3d) return;
            const now = performance.now();
            if (!force && now - lastRun < 120) { schedule(); return; }
            lastRun = now;
            const W = ui.map.clientWidth, H = ui.map.clientHeight;
            const wanted = [];
            const panoMode = !!ctx;
            let hHalf = 0, camBearing = 0;
            if (panoMode) {
                const vfov = map3d.getVerticalFieldOfView();
                hHalf = Math.atan(Math.tan(vfov * Math.PI / 360) * W / H) * 180 / Math.PI;
                camBearing = map3d.getBearing();
            }
            for (const p of pois) {
                if (!cats[p.cat]) continue;
                let distM = null;
                if (panoMode) {
                    distM = haversine(ctx.obs.lat, ctx.obs.lng, p.lat, p.lng);
                    if (distM < 60 || distM > PANO_RADIUS[p.cat]) continue;
                    if (Math.abs(angleDiff(bearingTo(ctx.obs, p), camBearing)) > hHalf + 2) continue;
                    const v = vis.get(p.id);
                    if (v === false) continue;
                    if (v === undefined) los.queue(p);
                }
                const pt = map3d.project([p.lng, p.lat]);
                if (!pt || pt.x < -20 || pt.x > W + 20 || pt.y < 40 || pt.y > H + 10) continue;
                wanted.push({ p, pt, distM, s: priority(p, distM == null ? null : distM / 1000) });
            }
            wanted.sort((a, b) => b.s - a.s);
            const boxes = [], keep = new Set();
            const max = panoMode ? 45 : 60;
            // Étiquettes qui se chevauchent : on monte la suivante d'un cran (trait plus long), comme PeakVisor
            const stems = panoMode ? [14, 58, 102, 146] : [14, 50];
            const hits = (box) => boxes.some((b) => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1);
            for (const w of wanted) {
                if (keep.size >= max) break;
                const len = Math.max(w.p.name.length, 9);
                const bw = Math.min(190, len * 6.6 + 34), bh = 40;
                let placed = null;
                for (const stem of stems) {
                    const box = { x1: w.pt.x - bw / 2, x2: w.pt.x + bw / 2, y1: w.pt.y - stem - bh, y2: w.pt.y - stem };
                    if (box.y1 < 60) break;
                    if (!panoMode && (box.x1 < 2 || box.x2 > W - 2)) break;   // vue d'ensemble : pas d'étiquette coupée au bord
                    if (!hits(box)) { placed = { box, stem }; break; }
                }
                if (!placed) continue;
                boxes.push(placed.box);
                keep.add(w.p.id);
                show(w.p, w.distM, placed.stem);
            }
            markers.forEach((m, id) => { if (!keep.has(id)) { m.marker.remove(); markers.delete(id); } });
        }

        function schedule() {
            if (raf) return;
            raf = requestAnimationFrame(() => { raf = 0; refresh(); });
        }

        /* Ligne de vue (panorama) : le sommet est-il caché par le relief entre l'observateur et lui ?
           On suit la ligne droite œil → sommet et on compare avec l'altitude du relief affiché. */
        const los = (() => {
            const queue = [];
            let busy = false;
            /* Test par angle : depuis l'œil, l'obstacle doit dépasser l'angle du sommet d'une marge nette.
               (Le relief à ~30 m arrondit les sommets : leur propre épaule dépasse un peu la ligne de vue.) */
            function test(p) {
                const o = ctx.obs;
                const h0 = ctx.eye;
                const hT = map3d.queryTerrainElevation([p.lng, p.lat]);
                if (hT == null) return undefined;
                const dist = haversine(o.lat, o.lng, p.lat, p.lng);
                const aT = Math.atan2(hT - h0, dist);
                const n = Math.max(24, Math.min(160, Math.round(dist / 100)));
                let unknown = 0;
                for (let i = 1; i < n; i++) {
                    const f = i / n;
                    const s = dist * f;
                    if (s < 80) continue;                       // le sol sous nos pieds
                    if (f > 0.97) break;                        // le sommet lui-même
                    const h = map3d.queryTerrainElevation([o.lng + (p.lng - o.lng) * f, o.lat + (p.lat - o.lat) * f]);
                    if (h == null) { unknown++; continue; }
                    const margin = (f > 0.85 ? 0.9 : 0.35) * Math.PI / 180;
                    if (Math.atan2(h - h0, s) > aT + margin) return false;
                }
                return unknown > n / 3 ? undefined : true;
            }
            function run() {
                busy = true;
                const t0 = performance.now();
                while (queue.length && performance.now() - t0 < 12) {
                    const p = queue.shift();
                    if (!ctx || vis.has(p.id)) continue;
                    const r = test(p);
                    if (r !== undefined) vis.set(p.id, r);
                }
                if (queue.length && ctx) setTimeout(run, 0);
                else { busy = false; schedule(); }
            }
            return {
                queue(p) {
                    if (queue.includes(p)) return;
                    queue.push(p);
                    if (!busy) setTimeout(run, 0);
                },
                reset() { queue.length = 0; }
            };
        })();

        return {
            schedule,
            refresh(force) { refresh(force); },
            set(items) { pois = items; refresh(true); },
            clear() { pois = []; clearMarkers(); ctx = null; vis.clear(); los.reset(); },
            setPanorama(c) { ctx = c; vis.clear(); los.reset(); clearMarkers(); },
            retestUnknown() { schedule(); },
            get count() { return markers.size; },
            inspect() {   // diagnostic (tests)
                return pois.map((p) => {
                    const pt = map3d.project([p.lng, p.lat]);
                    return { name: p.name, vis: vis.get(p.id), dist: ctx ? Math.round(haversine(ctx.obs.lat, ctx.obs.lng, p.lat, p.lng)) : null,
                        dB: ctx ? Math.round(angleDiff(bearingTo(ctx.obs, p), map3d.getBearing())) : null, x: Math.round(pt.x), y: Math.round(pt.y), shown: markers.has(p.id) };
                });
            }
        };
    })();

    /* ---------------- Panorama ---------------- */
    const pano = (() => {
        let obs = null, eye = 0, bearing = 0, pitch = 88, active = false;
        let drag = null;
        const handlers = ['dragPan', 'dragRotate', 'touchZoomRotate', 'scrollZoom', 'doubleClickZoom', 'keyboard', 'touchPitch', 'boxZoom'];

        /* Point où le regard touche le relief : MapLibre dessine bien le premier plan quand le centre
           de la vue est posé sur le relief (sinon le sol proche reste gris). */
        function groundHit() {
            const r = Math.PI / 180;
            const slope = Math.tan((90 - pitch) * r);          // descente du regard par mètre (négatif : regard vers le haut)
            const cosLat = Math.cos(obs.lat * r);
            const sinB = Math.sin(bearing * r), cosB = Math.cos(bearing * r);
            let prev = null;
            for (let s = 40; s < 45000; s *= 1.07) {
                const lat = obs.lat + (s * cosB) / 111320;
                const lng = obs.lng + (s * sinB) / (111320 * cosLat);
                const h = map3d.queryTerrainElevation([lng, lat]);
                if (h == null) { prev = null; continue; }
                const ray = eye - slope * s;
                if (h >= ray) {
                    // affinage entre le pas précédent et celui-ci
                    if (prev) {
                        const f = (prev.ray - prev.h) / ((prev.ray - prev.h) - (ray - h));
                        return { lng: prev.lng + (lng - prev.lng) * f, lat: prev.lat + (lat - prev.lat) * f, h: prev.h + (h - prev.h) * f };
                    }
                    return { lng, lat, h };
                }
                prev = { lng, lat, h, ray };
            }
            return null;
        }

        function apply() {
            if (!map3d || !obs) return;
            const hit = groundHit();
            let opts;
            if (hit) {
                opts = map3d.calculateCameraOptionsFromTo([obs.lng, obs.lat], eye, [hit.lng, hit.lat], hit.h);
                opts.bearing = bearing;            // évite un petit écart d'arrondi sur la direction affichée
            } else {
                // regard au-dessus de l'horizon : pas de sol visé
                opts = map3d.calculateCameraOptionsFromCameraLngLatAltRotation([obs.lng, obs.lat], eye, bearing, pitch, 0);
            }
            // roll = 0 explicite : sans lui, MapLibre 5 renvoie roll « undefined » et la caméra devient inutilisable
            if (opts.roll === undefined || Number.isNaN(opts.roll)) opts.roll = 0;
            map3d.setCenterClampedToGround(!!hit);
            map3d.jumpTo(opts);
            const cards = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
            const b = (bearing + 360) % 360;
            ui.heading.textContent = `${cards[Math.round(b / 45) % 8]} ${Math.round(b)}°`;
        }

        function onDown(e) {
            if (!active) return;
            drag = drag || { pts: new Map() };
            drag.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            ui.map.setPointerCapture && ui.map.setPointerCapture(e.pointerId);
            if (drag.pts.size === 2) {
                const [a, b] = [...drag.pts.values()];
                drag.startDist = Math.hypot(a.x - b.x, a.y - b.y);
                drag.startFov = map3d.getVerticalFieldOfView();
            }
        }
        function onMove(e) {
            if (!active || !drag || !drag.pts.has(e.pointerId)) return;
            const prev = drag.pts.get(e.pointerId);
            const cur = { x: e.clientX, y: e.clientY };
            drag.pts.set(e.pointerId, cur);
            if (drag.pts.size === 1) {
                const vfov = map3d.getVerticalFieldOfView();
                const degPerPx = vfov / ui.map.clientHeight;
                bearing = (bearing - (cur.x - prev.x) * degPerPx + 360) % 360;
                pitch = Math.max(72, Math.min(94, pitch + (cur.y - prev.y) * degPerPx));
                apply();
            } else if (drag.pts.size === 2 && drag.startDist) {
                const [a, b] = [...drag.pts.values()];
                const dist = Math.hypot(a.x - b.x, a.y - b.y);
                setFov(drag.startFov * drag.startDist / Math.max(20, dist));
            }
        }
        function onUp(e) {
            if (!drag) return;
            drag.pts.delete(e.pointerId);
            if (drag.pts.size < 2) drag.startDist = 0;
            if (!drag.pts.size) drag = null;
            labels.refresh(true);
        }
        function onWheel(e) {
            if (!active) return;
            e.preventDefault();
            setFov(map3d.getVerticalFieldOfView() * (e.deltaY > 0 ? 1.1 : 0.9));
        }
        function setFov(v) {
            map3d.setVerticalFieldOfView(Math.max(25, Math.min(100, v)));
            apply();
            labels.schedule();
        }

        function start(p) {
            obs = { lat: p.lat, lng: p.lng };
            active = true;
            handlers.forEach((h) => map3d[h] && map3d[h].disable());
            map3d.setTerrain({ source: 'dem', exaggeration: 1 });   // relief réel pour le panorama
            map3d.setVerticalFieldOfView(78);
            ui.map.addEventListener('pointerdown', onDown);
            ui.map.addEventListener('pointermove', onMove);
            ui.map.addEventListener('pointerup', onUp);
            ui.map.addEventListener('pointercancel', onUp);
            ui.map.addEventListener('wheel', onWheel, { passive: false });
            // Regarde vers la suite du parcours si on est sur la trace, sinon vers le nord
            bearing = p.towards != null ? p.towards : 0;
            pitch = 88;
            // Altitude de l'œil : relief affiché au point (le relief se charge : on attend un peu si besoin)
            const settle = (tries) => {
                if (!active) return;
                const g = map3d.queryTerrainElevation([obs.lng, obs.lat]);
                const ground = g != null ? g : (p.ele != null ? p.ele : 0);
                eye = ground + EYE_HEIGHT;
                labels.setPanorama({ obs, eye });
                apply();
                ui.panoInfo.textContent = `${Math.round(ground)} m · glisse pour tourner, pince pour zoomer`;
                if (g == null && tries > 0) setTimeout(() => settle(tries - 1), 400);
                else POI.around(obs.lat, obs.lng)
                    .then((items) => { if (active) { labels.set(items); status(''); } })
                    .catch(() => status('Noms des sommets indisponibles (OpenStreetMap ne répond pas).', 5000));
            };
            // Vue rapprochée d'abord pour charger le relief du point avec précision
            map3d.jumpTo({ center: [obs.lng, obs.lat], zoom: 14, pitch: 0 });
            status('Chargement du panorama…');
            map3d.once('idle', () => settle(5));
        }

        function stop() {
            if (!active) return;
            active = false;
            obs = null;
            ui.map.removeEventListener('pointerdown', onDown);
            ui.map.removeEventListener('pointermove', onMove);
            ui.map.removeEventListener('pointerup', onUp);
            ui.map.removeEventListener('pointercancel', onUp);
            ui.map.removeEventListener('wheel', onWheel);
            if (!map3d) return;
            handlers.forEach((h) => map3d[h] && map3d[h].enable());
            map3d.dragRotate.enable();
            map3d.setCenterClampedToGround(true);
            map3d.setVerticalFieldOfView(36.87);
            map3d.setTerrain({ source: 'dem', exaggeration: EXAGGERATION });
        }

        return { start, stop, get active() { return active; }, get observer() { return obs; } };
    })();

    function pickPoint(e) {
        const t = currentTrack;
        // Point de la trace le plus proche du toucher (à l'écran), sinon l'endroit touché
        let best = null, bestD = Infinity;
        const step = t ? Math.max(1, Math.floor(t.pts.length / 1500)) : 1;
        for (let i = 0; t && i < t.pts.length; i += step) {
            const q = map3d.project([t.pts[i].lng, t.pts[i].lat]);
            const dd = (q.x - e.point.x) ** 2 + (q.y - e.point.y) ** 2;
            if (dd < bestD) { bestD = dd; best = i; }
        }
        let p;
        if (best !== null && bestD < 45 * 45) {
            const pt = t.pts[best];
            const ahead = pointAt(t, Math.min(t.total, t.cum[best] + 400));
            p = { lat: pt.lat, lng: pt.lng, ele: pt.ele, towards: ahead.lat === pt.lat && ahead.lng === pt.lng ? null : bearingTo(pt, ahead) };
        } else {
            p = { lat: e.lngLat.lat, lng: e.lngLat.lng, ele: null, towards: map3d.getBearing() };
        }
        setMode('panorama', p);
    }

    function setMode(next, p) {
        if (!map3d) return;
        fly.pause();
        const prev = mode;
        mode = next;
        ui.root.dataset.mode = next;
        ui.panoBtn.classList.toggle('active', next === 'pick');
        ui.fly.hidden = next === 'panorama' || !currentTrack;
        ui.pano.hidden = next !== 'panorama';
        ui.side.hidden = next === 'panorama';
        ui.heading.hidden = next !== 'panorama';
        updateBottom();
        if (trailPopup) { trailPopup.remove(); trailPopup = null; }
        if (next === 'pick') {
            if (prev === 'overview') savedCam = { center: map3d.getCenter(), zoom: map3d.getZoom(), bearing: map3d.getBearing(), pitch: map3d.getPitch() };
            if (prev === 'panorama') { pano.stop(); setTraceStyle(false); labels.clear(); }
            overviewCamera(true);     // avec une trace : toute la trace visible pour choisir le point
            status(currentTrack ? 'Touche un point de ta trace (ou n\'importe où) pour voir le panorama depuis là.'
                : 'Touche l\'endroit d\'où tu veux voir le panorama.');
            return;
        }
        status('');
        fly.showMarker(next !== 'panorama');
        if (next === 'panorama') {
            labels.clear();
            pano.start(p);
            setTraceStyle(true);
            return;
        }
        setTraceStyle(false);
        if (prev === 'panorama') {
            pano.stop();
            labels.clear();
            overviewCamera(true);
        }
        if (prev !== 'overview') setTimeout(() => loadArea(false), 1300);
    }

    // Accès depuis « Ma trace » et « Explorer » (avec ou sans trace)
    const btn = $('view3d-btn');
    if (btn) btn.addEventListener('click', openFromMap);
    // Sur Explorer, le moteur 3D se prépare en arrière-plan
    document.addEventListener('mr:page', (e) => { if (e.detail === 'explore') preload(null); });
    window.View3D = { open, openFromMap, close, preload, get map() { return map3d; }, get mode() { return mode; }, _inspect: () => labels.inspect() };
})();
