/* =====================================================================
   ONGLET « ITINÉRAIRES »
   - Camptocamp : itinéraires de la zone affichée (API publique v6, contenu CC-BY-SA),
     fiche avec cotations, description et dernières sorties, chargement dans « Ma trace ».
   - Visorando : pas d'API publique. Bouton vers les randos de la commune affichée,
     aperçu par le widget officiel (carte + profil), puis import du GPX téléchargé
     avec ton compte (nom, n°, lien et aperçu gardés).
   - Mes itinéraires : bibliothèque locale des traces importées, disponibles hors-ligne.
   Chargé APRÈS app.js, explore.js et sorties.js.
   ===================================================================== */
(function () {
    'use strict';

    const C2C_API = 'https://api.camptocamp.org';
    const C2C_SITE = 'https://www.camptocamp.org';
    const MIN_ZOOM = 11;
    const C2C_ATTRIB = 'Itinéraires &copy; <a href="https://www.camptocamp.org">Camptocamp.org</a> (CC-BY-SA)';

    /* Activités Camptocamp : une couleur et une icône chacune */
    const C2C_ACT = {
        skitouring: { label: 'Ski de rando', color: '#1c7ed6', path: '<path d="M3 17 19 7M6 21 21 11"/><circle cx="18" cy="4" r="1.6"/>' },
        snowshoeing: { label: 'Raquettes', color: '#15aabf', path: '<ellipse cx="9" cy="12" rx="4" ry="7"/><ellipse cx="17" cy="12" rx="3" ry="6"/>' },
        hiking: { label: 'Randonnée', color: '#2f9e44', path: '<path d="M3 20 9.5 8l4 7 2.5-4L21 20Z"/>' },
        mountain_climbing: { label: 'Alpinisme', color: '#7048e8', path: '<path d="M3 20 10 8l3.5 5.5L16 10l5 10Z"/><path d="M10 8V3.5l4 1.6L10 6.6"/>' },
        snow_ice_mixed: { label: 'Neige, glace, mixte', color: '#4c6ef5', path: '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/>' },
        ice_climbing: { label: 'Cascade de glace', color: '#228be6', path: '<path d="M6 3h12l-2 6-2-2-2 8-2-6-2 4Z"/>' },
        rock_climbing: { label: 'Escalade', color: '#e8590c', path: '<path d="M5 20 9 6l5 3 5-5v16Z"/>' },
        via_ferrata: { label: 'Via ferrata', color: '#f08c00', path: '<path d="M7 3v18M17 3v18M7 8h10M7 13h10M7 18h10"/>' },
        mountain_biking: { label: 'VTT', color: '#a61e4d', path: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16 10 8h5l3 8M9 6h3"/>' },
        paragliding: { label: 'Parapente', color: '#d6336c', path: '<path d="M3 9c3-4 15-4 18 0"/><path d="M5 9l7 10 7-10"/>' },
        slacklining: { label: 'Slackline', color: '#868e96', path: '<path d="M3 7v12M21 7v12M3 12c6 3 12 3 18 0"/>' }
    };
    Object.keys(C2C_ACT).forEach((k) => { ICONS['c2c-' + k] = C2C_ACT[k].path; });
    Object.assign(ICONS, {
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
        link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
        bookmark: '<path d="M6 3h12v18l-6-4-6 4Z"/>',
        route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H16a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h7.5"/>'
    });

    const CONDITIONS = {
        excellent: ['Excellentes', '#2b8a3e'], good: ['Bonnes', '#74b816'], average: ['Moyennes', '#f08c00'],
        poor: ['Mauvaises', '#e03131'], awful: ['Exécrables', '#862e9c']
    };
    const ORIENT_FR = { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' };

    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const fmtDist = (m) => (m / 1000).toFixed(1).replace('.', ',') + ' km';
    const fmtInt = (n) => Math.round(n).toLocaleString('fr-FR');

    /* ---------- Coordonnées : Camptocamp travaille en Web Mercator (EPSG:3857) ---------- */
    const R = 6378137;
    const toMerc = (lat, lng) => [lng * Math.PI / 180 * R, Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * R];
    const fromMerc = (x, y) => [(2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI, x / R * 180 / Math.PI];

    function parseGeom(g) {
        if (!g) return null;
        try { return typeof g === 'string' ? JSON.parse(g) : g; } catch { return null; }
    }

    /* ---------- Réseau : fetch, puis module HTTP natif dans l'appli ---------- */
    async function getJson(url) {
        try {
            const r = await fetch(url, { headers: { Accept: 'application/json' } });
            if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
            return await r.json();
        } catch (e) {
            if (NATIVE && NATIVE.CapacitorHttp && !e.status) {
                const r = await NATIVE.CapacitorHttp.get({ url, headers: { Accept: 'application/json' }, responseType: 'json' });
                if (r.status >= 200 && r.status < 300) return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
                throw new Error('HTTP ' + r.status);
            }
            throw e;
        }
    }

    const loc = (doc) => {
        const ls = doc.locales || [];
        return ls.find((l) => l.lang === 'fr') || ls[0] || {};
    };
    const routeTitle = (doc) => {
        const l = loc(doc);
        return [l.title_prefix, l.title].filter(Boolean).join(' : ') || 'Itinéraire ' + doc.document_id;
    };

    /* Nettoie le texte Camptocamp (markdown + balises maison) pour un affichage simple */
    function cleanText(t) {
        return String(t || '')
            .replace(/\[img=[^\]]*\][\s\S]*?\[\/img\]/g, '')
            .replace(/\[img[^\]]*\/\]/g, '')
            .replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, '$1')
            .replace(/\[\[([^\]]*)\]\]/g, '$1')
            .replace(/\[(?:url|b|i|u|c|center|important|warning|abs|acr|toc)[^\]]*\]|\[\/[a-z]+\]/gi, '')
            .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
            .replace(/^#+\s*/gm, '')
            .replace(/\*\*|__/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    /* =====================================================================
       ÉTAT ET PAGE
       ===================================================================== */
    let page = 'trace';
    let mode = store.get('itinMode', 'c2c');                 // 'c2c' | 'visorando' | 'lib'
    let acts = new Set(store.get('itinActs', ['skitouring', 'hiking', 'snowshoeing', 'mountain_climbing']));
    let query = '';
    const layer = L.layerGroup();
    const renderer = L.canvas({ padding: 0.3, tolerance: 10 });
    let reqSeq = 0, timer = null;
    let previewLine = null;

    function setMode(m) {
        mode = m;
        store.set('itinMode', m);
        document.body.dataset.itin = m;
        document.querySelectorAll('#itin-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
        if (m === 'c2c') { refresh(); }
        else if (m === 'lib') renderLib();
        else if (m === 'visorando') updateNear();
    }

    function renderChips() {
        const box = $('itin-chips');
        box.textContent = '';
        Object.keys(C2C_ACT).forEach((k) => {
            const b = el('button', 'sp-chip');
            b.style.setProperty('--act', C2C_ACT[k].color);
            b.setAttribute('aria-pressed', String(acts.has(k)));
            b.innerHTML = icon('c2c-' + k);
            b.append(el('span', '', C2C_ACT[k].label));
            b.addEventListener('click', () => {
                if (acts.has(k)) acts.delete(k); else acts.add(k);
                store.set('itinActs', Array.from(acts));
                renderChips();
                refresh(true);
            });
            box.appendChild(b);
        });
    }

    function setInfo(text) { $('itin-info-text').textContent = text; }

    /* =====================================================================
       CAMPTOCAMP : itinéraires de la vue
       ===================================================================== */
    function mainAct(doc) {
        const a = (doc.activities || []).filter((x) => C2C_ACT[x]);
        return a.find((x) => acts.has(x)) || a[0] || 'hiking';
    }

    function routePoint(doc) {
        const g = parseGeom(doc.geometry && doc.geometry.geom);
        if (!g || !g.coordinates) return null;
        return fromMerc(g.coordinates[0], g.coordinates[1]);
    }

    function refresh(force) {
        clearTimeout(timer);
        timer = setTimeout(() => load(force), force ? 0 : 400);
    }

    async function load() {
        if (page !== 'itin' || mode !== 'c2c') return;
        layer.clearLayers();
        if (!acts.size) { setInfo('Choisis au moins une activité'); return; }
        if (map.getZoom() < MIN_ZOOM && !query) { setInfo('Zoome sur la carte pour voir les itinéraires'); return; }
        const seq = ++reqSeq;
        setInfo('Chargement…');
        const b = map.getBounds();
        const [x0, y0] = toMerc(b.getSouth(), b.getWest());
        const [x1, y1] = toMerc(b.getNorth(), b.getEast());
        const params = new URLSearchParams({ act: Array.from(acts).join(','), limit: '100', pl: 'fr' });
        if (query) params.set('q', query);
        else params.set('bbox', [x0, y0, x1, y1].map(Math.round).join(','));
        try {
            const data = await getJson(C2C_API + '/routes?' + params.toString());
            if (seq !== reqSeq) return;
            const docs = (data && data.documents) || [];
            let shown = 0;
            const bounds = [];
            docs.forEach((doc) => {
                const ll = routePoint(doc);
                if (!ll) return;
                const a = mainAct(doc);
                L.circleMarker(ll, {
                    renderer, radius: 8, weight: 2.5, color: '#fff', fillColor: C2C_ACT[a].color, fillOpacity: 1
                }).on('click', () => openRoute(doc.document_id)).addTo(layer);
                bounds.push(ll);
                shown++;
            });
            const total = data && data.total;
            setInfo(shown ? `${shown} itinéraire(s)` + (total > shown ? ` sur ${total} : zoome pour affiner` : '') : 'Aucun itinéraire ici pour ces activités');
            if (query && bounds.length) map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 14 });
        } catch (e) {
            console.warn('Camptocamp', e);
            if (seq !== reqSeq) return;
            if (navigator.onLine === false) setInfo('Hors-ligne : Camptocamp indisponible');
            // Dans un navigateur d'ordinateur, Camptocamp refuse les requêtes venant d'un autre site (CORS).
            // Dans l'appli, le module réseau natif n'a pas cette limite.
            else if (!NATIVE && e instanceof TypeError) setInfo('Camptocamp n\'accepte pas les requêtes depuis un navigateur d\'ordinateur : utilise l\'appli');
            else setInfo('Camptocamp ne répond pas, réessaie plus tard');
        }
    }

    /* ---------- Fiche d'un itinéraire ---------- */
    function ratings(doc) {
        const out = [];
        if (doc.global_rating) out.push(['Cotation', doc.global_rating]);
        if (doc.ski_rating) out.push(['Ski', doc.ski_rating]);
        if (doc.ski_exposition) out.push(['Exposition', doc.ski_exposition]);
        if (doc.labande_global_rating) out.push(['Labande', doc.labande_global_rating]);
        if (doc.hiking_rating) out.push(['Rando', doc.hiking_rating]);
        if (doc.snowshoe_rating) out.push(['Raquettes', doc.snowshoe_rating]);
        if (doc.rock_free_rating) out.push(['Escalade', doc.rock_free_rating]);
        if (doc.ice_rating) out.push(['Glace', doc.ice_rating]);
        if (doc.via_ferrata_rating) out.push(['Via ferrata', doc.via_ferrata_rating]);
        if (doc.engagement_rating) out.push(['Engagement', doc.engagement_rating]);
        return out;
    }

    function routeLine(doc) {
        const g = parseGeom(doc.geometry && doc.geometry.geom_detail);
        if (!g) return null;
        const lines = g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : [];
        const pts = [];
        lines.forEach((line) => line.forEach((c) => {
            const [lat, lng] = fromMerc(c[0], c[1]);
            pts.push({ lat, lng, ele: c.length > 2 && Number.isFinite(c[2]) && c[2] > 0 ? c[2] : null });
        }));
        return pts.length > 1 ? pts : null;
    }

    async function openRoute(id) {
        const box = $('itin-detail-content');
        box.textContent = '';
        box.appendChild(el('p', 'sp-empty', 'Chargement de la fiche…'));
        openPanel('itin-detail');
        let doc, outings = [];
        try {
            doc = await getJson(`${C2C_API}/routes/${id}?l=fr`);
        } catch (e) {
            box.textContent = '';
            box.appendChild(el('p', 'sp-empty', 'Fiche indisponible (réseau ou Camptocamp).'));
            return;
        }
        try {
            const assoc = doc.associations && doc.associations.recent_outings;
            outings = (assoc && assoc.documents) || [];
            if (!outings.length) {
                const o = await getJson(`${C2C_API}/outings?r=${id}&limit=6&pl=fr`);
                outings = (o && o.documents) || [];
            }
        } catch { /* pas de sorties */ }
        renderRoute(doc, outings);
    }

    function renderRoute(doc, outings) {
        const box = $('itin-detail-content');
        box.textContent = '';
        const l = loc(doc);
        const a = mainAct(doc);
        const url = `${C2C_SITE}/routes/${doc.document_id}/fr`;
        const pts = routeLine(doc);

        const head = el('div', 'it-head');
        const badge = el('span', 'it-badge');
        badge.style.background = C2C_ACT[a].color;
        badge.innerHTML = icon('c2c-' + a);
        const titles = el('div');
        titles.append(el('h3', 'it-title', routeTitle(doc)));
        const actsLine = (doc.activities || []).filter((x) => C2C_ACT[x]).map((x) => C2C_ACT[x].label).join(' · ');
        titles.append(el('div', 'it-sub', actsLine + (doc.areas && doc.areas.length ? ' · ' + doc.areas.map((ar) => loc(ar).title).filter(Boolean).slice(-1)[0] : '')));
        head.append(badge, titles);

        // Chiffres clés
        const grid = el('div', 'sd-grid');
        const add = (label, val) => { if (val === null || val === undefined || val === '') return; const c = el('div', 'sd-stat'); c.append(el('strong', '', String(val)), el('span', '', label)); grid.appendChild(c); };
        add('Dénivelé +', doc.height_diff_up ? '+' + fmtInt(doc.height_diff_up) + ' m' : null);
        add('Alt. max', doc.elevation_max ? fmtInt(doc.elevation_max) + ' m' : null);
        add('Orientation', (doc.orientations || []).map((o) => ORIENT_FR[o] || o).join(' ') || null);
        add('Durée', (doc.durations || []).length ? doc.durations.join(', ') + ' j' : null);
        ratings(doc).forEach(([k, v]) => add(k, v));
        if (pts) {
            let d = 0;
            for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
            add('Longueur tracé', fmtDist(d));
        }

        // Dernières sorties
        const outBox = el('div', 'it-outings');
        outBox.appendChild(el('h4', '', 'Dernières sorties'));
        if (!outings.length) outBox.appendChild(el('p', 'it-muted', 'Aucune sortie publiée.'));
        outings.slice(0, 6).forEach((o) => {
            const row = el('a', 'it-outing');
            row.href = `${C2C_SITE}/outings/${o.document_id}/fr`;
            row.target = '_blank'; row.rel = 'noopener noreferrer';
            const cond = CONDITIONS[o.condition_rating];
            const dot = el('span', 'it-cond');
            dot.style.background = cond ? cond[1] : '#ced4da';
            const txt = el('div');
            const date = o.date_start ? new Date(o.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
            txt.append(el('strong', '', date + (cond ? ' · conditions ' + cond[0].toLowerCase() : '')), el('span', '', loc(o).title || ''));
            row.append(dot, txt);
            outBox.appendChild(row);
        });

        // Description (repliée)
        const desc = el('div', 'it-desc');
        const parts = [['Résumé', l.summary], ['Description', l.description], ['Remarques', l.remarks], ['Matériel', l.gear], ['Historique', l.route_history]]
            .filter(([, t]) => t && cleanText(t));
        parts.forEach(([k, t], i) => {
            const d = el('details');
            if (i === 0) d.open = true;
            d.append(el('summary', '', k), el('p', '', cleanText(t)));
            desc.appendChild(d);
        });

        // Actions
        const actions = el('div', 'sd-actions');
        const action = (ico, label, fn, disabled) => {
            const b = el('button', 'sd-action');
            b.innerHTML = icon(ico);
            b.append(el('span', '', label));
            b.disabled = !!disabled;
            b.addEventListener('click', fn);
            actions.appendChild(b);
        };
        action('route', 'Ma trace', () => {
            closePanel('itin-detail');
            const name = routeTitle(doc);
            useTrace({ name, pts, source: 'c2c', url, activity: a });
        }, !pts);
        action('bookmark', 'Garder', async () => {
            await saveToLib({ name: routeTitle(doc), pts, source: 'c2c', url, activity: a, gain: doc.height_diff_up || null });
            toast('Ajouté à « Mes itinéraires » (disponible hors-ligne).');
        }, !pts);
        action('link', 'Camptocamp', () => window.open(url, '_blank', 'noopener'));

        box.append(head, grid);
        if (!pts) box.appendChild(el('p', 'it-muted', 'Pas de tracé détaillé sur Camptocamp pour cet itinéraire : seul le point de départ est connu.'));
        box.append(actions, outBox, desc, el('p', 'it-licence', 'Contenu collaboratif © Camptocamp.org, licence CC-BY-SA. Vérifie toujours les conditions et le bulletin avalanche.'));

        // Aperçu du tracé sur la carte
        if (previewLine) { map.removeLayer(previewLine); previewLine = null; }
        if (pts) previewLine = L.polyline(pts.map((p) => [p.lat, p.lng]), { color: C2C_ACT[a].color, weight: 4, opacity: 0.9, dashArray: '8 6' }).addTo(map);
    }

    /* =====================================================================
       MES ITINÉRAIRES (bibliothèque locale)
       ===================================================================== */
    async function getLib() { return (await safe(() => db.get('routesLib'))) || []; }

    async function saveToLib({ name, pts, source, url, activity, gain, vid }) {
        if (!pts || pts.length < 2) return null;
        const lib = await getLib();
        const same = lib.find((r) => (url && r.url === url) || (r.name === name && r.pts.length === pts.length));
        const t = buildTrack(name, pts);
        const item = {
            id: same ? same.id : Date.now(), name, source, url: url || null, activity: activity || null,
            vid: vid || (same && same.vid) || null,
            addedAt: same ? same.addedAt : Date.now(), dist: t.total, gain: t.hasEle ? t.gain : (gain || null),
            pts: pts.map((p) => ({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), ele: p.ele === null || p.ele === undefined ? null : Math.round(p.ele) }))
        };
        const next = lib.filter((r) => r.id !== item.id);
        next.unshift(item);
        await db.set('routesLib', next);
        if (mode === 'lib') renderLib();
        return item;
    }

    /* Charge une trace dans « Ma trace » et la garde dans la bibliothèque */
    async function useTrace({ name, pts, source, url, activity, vid }) {
        if (!pts) return;
        savedTrace = { name, pts };
        await safe(() => db.set('gpx', savedTrace));
        saveToLib({ name, pts, source, url, activity, vid });
        displayTrack(buildTrack(name, pts));
        toast(`« ${name} » chargé dans Ma trace. Pense à télécharger la carte hors-ligne (Menu > Cartes hors-ligne).`, 6000);
    }

    const SOURCE_LABEL = { c2c: 'Camptocamp', visorando: 'Visorando', gpx: 'Fichier GPX' };

    async function renderLib() {
        const box = $('itin-lib');
        const lib = await getLib();
        box.textContent = '';
        if (!lib.length) {
            box.appendChild(el('p', 'sp-empty', 'Aucun itinéraire enregistré. Ajoute-en depuis Camptocamp, Visorando ou un fichier GPX : ils restent disponibles hors-ligne.'));
            return;
        }
        lib.forEach((r) => {
            const card = el('div', 'sp-card it-lib-card');
            const color = r.source === 'c2c' && r.activity && C2C_ACT[r.activity] ? C2C_ACT[r.activity].color : r.source === 'visorando' ? '#5c940d' : '#495057';
            const thumb = el('div', 'sp-thumb');
            thumb.innerHTML = miniSvg(r.pts, color);
            const body = el('div', 'sp-card-body');
            body.append(el('strong', 'sp-card-title', r.name));
            body.append(el('span', 'sp-card-date', (SOURCE_LABEL[r.source] || 'Import') + ' · ajouté le ' + new Date(r.addedAt).toLocaleDateString('fr-FR')));
            const nums = el('div', 'sp-card-nums');
            [[fmtDist(r.dist || 0), 'Distance'], [r.gain ? '+' + fmtInt(r.gain) + ' m' : '–', 'D+']].forEach(([v, l]) => {
                const c = el('div'); c.append(el('strong', '', v), el('span', '', l)); nums.appendChild(c);
            });
            const btns = el('div', 'it-lib-actions');
            const mk = (ico, title, fn) => btns.appendChild(makeBtn(icon(ico), title, fn));
            mk('route', 'Charger dans Ma trace', () => useTrace(r));
            if (r.vid) mk('eye', 'Aperçu Visorando', () => openVisoPreview(r));
            if (r.url) mk('link', 'Ouvrir la fiche', () => window.open(r.url, '_blank', 'noopener'));
            mk('trash', 'Retirer', async () => {
                if (!confirm(`Retirer « ${r.name} » de mes itinéraires ?`)) return;
                await db.set('routesLib', (await getLib()).filter((x) => x.id !== r.id));
                renderLib();
            });
            body.append(nums, btns);
            card.append(thumb, body);
            box.appendChild(card);
        });
    }

    function miniSvg(pts, color) {
        const w = 72, h = 72, pad = 6;
        const step = Math.max(1, Math.floor(pts.length / 150));
        const xy = [];
        for (let i = 0; i < pts.length; i += step) xy.push([lon2xf(pts[i].lng, 0), lat2yf(pts[i].lat, 0)]);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        xy.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
        const k = Math.min((w - 2 * pad) / ((x1 - x0) || 1e-9), (h - 2 * pad) / ((y1 - y0) || 1e-9));
        const ox = (w - (x1 - x0) * k) / 2, oy = (h - (y1 - y0) * k) / 2;
        const d = xy.map(([x, y], i) => (i ? 'L' : 'M') + ((x - x0) * k + ox).toFixed(1) + ' ' + ((y - y0) * k + oy).toFixed(1)).join('');
        return `<svg viewBox="0 0 ${w} ${h}" class="sp-mini" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
    }

    /* =====================================================================
       VISORANDO
       - Bouton « autour de la carte » : ouvre la page Visorando de la commune
         au centre de la carte (commune trouvée par le géocodage IGN).
       - Aperçu : widget officiel « Insérer cet itinéraire sur mon site »
         (carte + profil), à partir du lien de la fiche, du n° ou du code du widget.
       - Import du GPX téléchargé sur le site, rangé avec son aperçu et son lien.
       Aucune donnée n'est extraite des widgets : ce sont des fenêtres Visorando.
       ===================================================================== */
    const VISO = 'https://www.visorando.com';
    const VISO_SEARCH = VISO + '/itineraires-randonnees.html';
    const visoMapUrl = (id) => `${VISO}/index.php?component=par&task=embedMap&idRandonnee=${id}`;
    const visoProfileUrl = (id) => `${VISO}/index.php?component=externe&task=showDiagramme&idRandonnee=${id}&ratioAltLong=10`;
    const visoFicheUrl = (id) => `${VISO}/index.php?component=rando&task=showRando&idRandonnee=${id}`;

    /* ---------- Commune au centre de la carte ---------- */
    const PLACE_CACHE = 'visoPlaces';
    let nearPlace = null, nearSeq = 0, nearTimer = null;

    const slugify = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const communeUrl = (city) => `${VISO}/randonnee-${slugify(city)}.html`;

    async function communeAt(lat, lng) {
        const key = lat.toFixed(2) + ',' + lng.toFixed(2);
        const cache = store.get(PLACE_CACHE, {});
        if (cache[key]) return cache[key];
        const j = await getJson(`https://data.geopf.fr/geocodage/reverse?lon=${lng.toFixed(5)}&lat=${lat.toFixed(5)}&index=address&limit=1`);
        const f = j && j.features && j.features[0];
        const city = f && f.properties && f.properties.city;
        if (!city) return null;
        const keys = Object.keys(cache);
        if (keys.length > 300) keys.slice(0, 100).forEach((k) => delete cache[k]);
        cache[key] = city;
        store.set(PLACE_CACHE, cache);
        return city;
    }

    function updateNear() {
        clearTimeout(nearTimer);
        nearTimer = setTimeout(async () => {
            const seq = ++nearSeq;
            const c = map.getCenter();
            let city = null;
            try { city = await communeAt(c.lat, c.lng); } catch { city = null; }
            if (seq !== nearSeq) return;
            nearPlace = city;
            $('viso-near-label').textContent = city ? `Randos Visorando autour de ${city}` : 'Chercher une rando sur Visorando';
        }, 400);
    }

    $('viso-near').insertAdjacentHTML('afterbegin', icon('search'));
    $('viso-near').addEventListener('click', () => {
        window.open(nearPlace ? communeUrl(nearPlace) : VISO_SEARCH, '_blank', 'noopener');
    });

    /* ---------- Lecture de ce qui a été collé ---------- */
    const decodeHtml = (t) => { const d = document.createElement('textarea'); d.innerHTML = t; return d.value.trim(); };

    async function getText(url) {
        try {
            const r = await fetch(url);
            if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
            return await r.text();
        } catch (e) {
            if (NATIVE && NATIVE.CapacitorHttp && !e.status) {
                const r = await NATIVE.CapacitorHttp.get({ url, responseType: 'text' });
                if (r.status >= 200 && r.status < 300) return String(r.data);
                throw new Error('HTTP ' + r.status);
            }
            throw e;
        }
    }

    /* Renvoie { vid, url, title } ou lève une erreur lisible */
    async function parseVisoInput(raw) {
        const s = String(raw || '').trim();
        if (!s) throw new Error('Colle le lien de la fiche Visorando, son n° ou le code du widget.');
        // Code du widget, ou lien qui contient déjà le n°
        let m = s.match(/idRandonnee=(\d{3,})/);
        if (m) {
            const vid = m[1];
            const link = s.match(/href="(https?:\/\/www\.visorando\.com\/[a-z]{0,2}\/?(?:randonnee|walk|wanderung)-[^"]+)"/i);
            const t = s.match(/title="Voir cette trace sur Visorando"\s*>([^<]+)</i) || s.match(/Carte pour <a[^>]*>([^<]+)</i);
            return { vid, url: link ? link[1] : visoFicheUrl(vid), title: t ? decodeHtml(t[1]) : null };
        }
        // N° seul (affiché dans la « Fiche technique »)
        m = s.match(/^n?°?\s*(\d{5,})$/i);
        if (m) return { vid: m[1], url: visoFicheUrl(m[1]), title: null };
        // Lien de la fiche : on lit la page une fois pour y trouver le n°
        m = s.match(/(?:https?:\/\/)?(?:www\.)?visorando\.com\/[^\s"'<>]+/i);
        if (!m) throw new Error('Ce n\'est pas un lien Visorando. Colle le lien de la fiche, son n° ou le code du widget.');
        const url = /^https?:/i.test(m[0]) ? m[0] : 'https://' + m[0].replace(/^www\./i, 'www.');
        let html;
        try { html = await getText(url); }
        catch { throw new Error(NATIVE ? 'Impossible de lire la fiche (réseau ?). Colle plutôt son n° (en haut de la « Fiche technique »).' : 'Le navigateur bloque la lecture de la fiche : colle plutôt son n° (en haut de la « Fiche technique ») ou le code du widget. Dans l\'appli, le lien suffit.'); }
        const id = html.match(/n(?:°|&deg;|&#176;)\s*(\d{5,})/i) || html.match(/idRandonnee=(\d{3,})/);
        if (!id) throw new Error('N° de randonnée introuvable sur cette page. Colle plutôt son n° (en haut de la « Fiche technique »).');
        const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const title = h1 ? decodeHtml(h1[1].replace(/<[^>]+>/g, '')) : null;
        return { vid: id[1], url: url.split('#')[0], title: title || null };
    }

    /* ---------- Aperçu (widgets officiels Visorando) ---------- */
    function visoFrames(info) {
        const box = el('div', 'viso-frames');
        const mapWrap = el('div', 'viso-frame viso-map');
        const f1 = document.createElement('iframe');
        f1.src = visoMapUrl(info.vid);
        f1.title = 'Carte Visorando';
        f1.loading = 'lazy';
        f1.setAttribute('allowfullscreen', '');
        f1.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        mapWrap.appendChild(f1);
        const profWrap = el('div', 'viso-frame viso-profile');
        const f2 = document.createElement('iframe');
        f2.src = visoProfileUrl(info.vid);
        f2.title = 'Profil Visorando';
        f2.loading = 'lazy';
        f2.setAttribute('scrolling', 'no');
        profWrap.appendChild(f2);
        const credit = el('p', 'it-licence');
        credit.append('Carte et profil fournis par ');
        const a = el('a', '', 'Visorando');
        a.href = info.url; a.target = '_blank'; a.rel = 'noopener';
        credit.append(a, '. La trace reste la propriété de son auteur.');
        if (!navigator.onLine) box.appendChild(el('p', 'it-muted', 'Hors-ligne : l\'aperçu Visorando a besoin du réseau.'));
        box.append(mapWrap, profWrap, credit);
        return box;
    }

    let visoCurrent = null;       // aperçu affiché dans l'onglet (sert à l'import)

    function showPreview(info) {
        visoCurrent = info;
        const box = $('viso-preview');
        box.textContent = '';
        box.hidden = false;
        const head = el('div', 'viso-head');
        head.append(el('strong', 'viso-title', info.title || `Randonnée Visorando n°${info.vid}`));
        const close = makeBtn(icon('x'), 'Fermer l\'aperçu', () => { box.hidden = true; box.textContent = ''; visoCurrent = null; $('viso-import').textContent = 'Importer le GPX téléchargé'; });
        head.appendChild(close);
        const actions = el('div', 'viso-actions');
        const open = el('button', 'btn primary');
        open.innerHTML = icon('link');
        open.append(el('span', '', 'Ouvrir la fiche (GPX)'));
        open.addEventListener('click', () => window.open(info.url, '_blank', 'noopener'));
        actions.appendChild(open);
        box.append(head, visoFrames(info), actions);
        $('viso-import').textContent = 'Importer le GPX de cette rando';
    }

    $('viso-preview-btn').addEventListener('click', async () => {
        const btn = $('viso-preview-btn');
        btn.disabled = true;
        const label = btn.textContent;
        btn.textContent = 'Recherche…';
        try { showPreview(await parseVisoInput($('viso-url').value)); }
        catch (e) { toast(e.message, 6000); }
        finally { btn.disabled = false; btn.textContent = label; }
    });

    /* Aperçu depuis « Mes itinéraires » */
    function openVisoPreview(r) {
        const box = $('itin-detail-content');
        box.textContent = '';
        const head = el('div', 'it-head');
        const badge = el('div', 'it-badge');
        badge.style.background = '#5c940d';
        badge.innerHTML = icon('route');
        const t = el('div');
        t.append(el('h3', 'it-title', r.name), el('span', 'it-sub', 'Visorando · n°' + r.vid));
        head.append(badge, t);
        const actions = el('div', 'sd-actions');
        const action = (ico, label, fn) => {
            const b = el('button', 'sd-action');
            b.innerHTML = icon(ico);
            b.append(el('span', '', label));
            b.addEventListener('click', fn);
            actions.appendChild(b);
        };
        action('route', 'Ma trace', () => { closePanel('itin-detail'); useTrace(r); });
        action('link', 'Fiche', () => window.open(r.url || visoFicheUrl(r.vid), '_blank', 'noopener'));
        box.append(head, visoFrames({ vid: r.vid, url: r.url || visoFicheUrl(r.vid) }), actions);
        openPanel('itin-detail');
    }

    /* ---------- Import du GPX téléchargé ---------- */
    $('viso-file').addEventListener('change', async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!f) return;
        try {
            const parsed = parseGpx(await f.text(), f.name.replace(/\.gpx$/i, ''));
            let info = visoCurrent;
            if (!info && ($('viso-url').value || '').trim()) {
                try { info = await parseVisoInput($('viso-url').value); } catch { info = null; }
            }
            const name = (info && info.title) || parsed.name;
            await useTrace({ name, pts: parsed.pts, source: 'visorando', url: info ? info.url : null, vid: info ? info.vid : null, activity: null });
            $('viso-url').value = '';
        } catch (e) {
            toast(e.message);
        }
    });
    $('viso-import').addEventListener('click', () => $('viso-file').click());

    /* =====================================================================
       BRANCHEMENTS
       ===================================================================== */
    document.querySelectorAll('#itin-mode button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));
    $('itin-search').addEventListener('change', () => { query = $('itin-search').value.trim(); refresh(true); });
    $('itin-search-btn').innerHTML = icon('search');
    $('itin-search-btn').addEventListener('click', () => { query = $('itin-search').value.trim(); refresh(true); });

    document.addEventListener('mr:page', (ev) => {
        const prev = page;
        page = ev.detail;
        if (page === 'itin') {
            layer.addTo(map);
            map.attributionControl.addAttribution(C2C_ATTRIB);
            setMode(mode);
        } else if (prev === 'itin') {
            layer.remove();
            if (previewLine) { map.removeLayer(previewLine); previewLine = null; }
            map.attributionControl.removeAttribution(C2C_ATTRIB);
        }
    });
    map.on('moveend', () => {
        if (page !== 'itin') return;
        if (mode === 'c2c' && !query) refresh();
        else if (mode === 'visorando') updateNear();
    });


    renderChips();
    document.body.dataset.itin = mode;
    window.Itineraires = { openRoute, saveToLib, renderLib, cleanText, fromMerc, toMerc, parseVisoInput, slugify };
})();
