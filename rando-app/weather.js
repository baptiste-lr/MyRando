/* =====================================================================
   MÉTÉO & ENNEIGEMENT (Open-Meteo)
   Chargé APRÈS app.js et explore.js : réutilise map, $, toast, openPanel, closePanel,
   haversine, track, lastFix.
   Principe : 1 seule requête pour les points utiles (départ, sommet, arrivée de la trace),
   altitude corrigée via le paramètre "elevation". Le service worker garde la dernière
   réponse pour le hors-ligne (voir handleWeather dans sw.js).
   Les valeurs de neige sont MODÉLISÉES : ce n'est pas une mesure et ça ne remplace
   pas le bulletin avalanche (BERA).
   ===================================================================== */
(function () {
    'use strict';

    /* ---------- Réglages ---------- */
    const API_URL = 'https://api.open-meteo.com/v1/forecast';
    const ELEV_URL = 'https://api.open-meteo.com/v1/elevation';
    const HOURLY = [
        'temperature_2m', 'apparent_temperature', 'precipitation', 'snowfall', 'snow_depth',
        'weather_code', 'wind_speed_10m', 'wind_gusts_10m', 'freezing_level_height'
    ].join(',');
    const PAST_DAYS = 3;            // pour calculer la neige fraîche sur 72 h
    const FORECAST_DAYS = 4;
    const MAX_AGE_MS = 30 * 60 * 1000;   // en dessous, on réutilise la dernière réponse sans réseau
    const WINDOW_H = 6;             // les alertes regardent les 6 h après l'heure de départ
    const GUST_ALERT = 60;          // km/h
    const RAIN_ALERT = 10;          // mm sur 6 h
    const FRESH_SNOW_ALERT = 20;    // cm sur 24 h
    const HEAT_ALERT = 30;          // °C
    const COLD_ALERT = -15;         // °C ressenti
    // Nom du lieu (commune, département) : géocodage inverse OpenStreetMap.
    // Politique d'usage : 1 requête/s maximum, d'où la file d'attente et le cache local.
    const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';
    const PLACE_KEY = 'weatherPlaces';
    const MAX_PLACES = 200;
    const PLACE_DELAY_MS = 1100;

    /* ---------- État ---------- */
    const state = { data: null, sig: '', loading: false, day: null, hour: null, point: 0 };

    const daySel = $('weather-day');
    const hourSel = $('weather-hour');

    /* ---------- Outils ---------- */
    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    const pad2 = (n) => String(n).padStart(2, '0');

    // Nombre arrondi, "–" si absent, et jamais "-0"
    function num(v, d = 0) {
        if (v === null || v === undefined || !Number.isFinite(v)) return '–';
        const r = Number(v.toFixed(d));
        return (r === 0 ? 0 : r).toFixed(d);
    }

    /* Pictogrammes météo (SVG, trait simple) */
    const CLOUD = '<path d="M7 14h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A2.9 2.9 0 0 0 7 14Z"/>';
    Object.assign(ICONS, {
        'wx-sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
        'wx-suncloud': '<path d="M8 3v1.5M3.5 7.5H5M4.6 3.6l1 1M12.5 6.8a4 4 0 0 0-7.6 2.4"/><path d="M8 20h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A2.9 2.9 0 0 0 8 20Z"/>',
        'wx-cloud': '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18Z"/>',
        'wx-fog': '<path d="M7 6h10M4 10h16M3 14h18M6 18h12"/>',
        'wx-drizzle': CLOUD + '<path d="M8 18v.01M12 19v.01M16 18v.01"/>',
        'wx-rain': CLOUD + '<path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
        'wx-snow': CLOUD + '<path d="M8 18h.01M12 20h.01M16 18h.01M10 22h.01M14 22h.01"/>',
        'wx-storm': CLOUD + '<path d="m12 14-2 4h3l-2 4"/>',
        'wx-unknown': '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7M12 17h.01"/>',
        pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>'
    });
    function wmo(code) {
        if (code === null) return { icon: 'wx-unknown', text: 'Inconnu' };
        if (code === 0) return { icon: 'wx-sun', text: 'Dégagé' };
        if (code === 1) return { icon: 'wx-suncloud', text: 'Plutôt dégagé' };
        if (code === 2) return { icon: 'wx-suncloud', text: 'Nuageux' };
        if (code === 3) return { icon: 'wx-cloud', text: 'Couvert' };
        if (code === 45 || code === 48) return { icon: 'wx-fog', text: 'Brouillard' };
        if (code >= 51 && code <= 57) return { icon: 'wx-drizzle', text: 'Bruine' };
        if (code === 66 || code === 67) return { icon: 'wx-rain', text: 'Pluie verglaçante' };
        if (code >= 61 && code <= 65) return { icon: 'wx-rain', text: 'Pluie' };
        if (code >= 71 && code <= 77) return { icon: 'wx-snow', text: 'Neige' };
        if (code >= 80 && code <= 82) return { icon: 'wx-rain', text: 'Averses' };
        if (code === 85 || code === 86) return { icon: 'wx-snow', text: 'Averses de neige' };
        if (code === 96 || code === 99) return { icon: 'wx-storm', text: 'Orage avec grêle' };
        if (code === 95) return { icon: 'wx-storm', text: 'Orage' };
        return { icon: 'wx-unknown', text: 'Code ' + code };
    }
    const wxIcon = (w) => icon(w.icon, 'ico wx ' + w.icon);

    function ago(ms) {
        const min = Math.round(ms / 60000);
        if (min < 1) return 'à l\'instant';
        if (min < 60) return 'il y a ' + min + ' min';
        const h = Math.round(min / 60);
        if (h < 48) return 'il y a ' + h + ' h';
        return 'il y a ' + Math.round(h / 24) + ' j';
    }

    /* ---------- Accès aux données horaires ---------- */
    function h(p, key, i) {
        const arr = p.hourly[key];
        const v = arr ? arr[i] : null;
        return (typeof v === 'number' && Number.isFinite(v)) ? v : null;
    }

    function sum(p, key, from, to) {          // [from, to[
        let s = 0, n = 0;
        for (let i = Math.max(0, from); i < Math.min(p.hourly.time.length, to); i++) {
            const v = h(p, key, i);
            if (v !== null) { s += v; n++; }
        }
        return n ? s : null;
    }

    function maxOf(p, key, from, to) {
        let m = null;
        for (let i = Math.max(0, from); i < Math.min(p.hourly.time.length, to); i++) {
            const v = h(p, key, i);
            if (v !== null && (m === null || v > m)) m = v;
        }
        return m;
    }

    function minOf(p, key, from, to) {
        let m = null;
        for (let i = Math.max(0, from); i < Math.min(p.hourly.time.length, to); i++) {
            const v = h(p, key, i);
            if (v !== null && (m === null || v < m)) m = v;
        }
        return m;
    }

    const pointEle = (p) => (p.ele !== null && p.ele !== undefined ? p.ele : p.modelEle);

    /* ---------- Temps local du lieu ---------- */
    // L'heure de l'API est celle du lieu (timezone=auto) : on la reconstruit avec le décalage UTC fourni
    function localNowKey() {
        const offset = state.data ? state.data.offset : 0;
        return new Date(Date.now() + offset * 1000).toISOString().slice(0, 13);   // "YYYY-MM-DDTHH"
    }
    const todayKey = () => localNowKey().slice(0, 10);
    const nowHour = () => Number(localNowKey().slice(11, 13));

    function indexFor(day, hour) {
        if (!state.data) return -1;
        return state.data.points[0].hourly.time.indexOf(day + 'T' + pad2(hour) + ':00');
    }

    /* ---------- Quels points interroger ? ---------- */
    function buildPoints() {
        const exploring = document.body.dataset.page === 'explore';

        if (!exploring && typeof track !== 'undefined' && track && track.pts.length > 1) {
            const pts = track.pts, n = pts.length;
            const cands = [{ label: 'Départ', i: 0 }];
            if (track.hasEle) {
                let m = 0;
                for (let i = 1; i < n; i++) if (pts[i].ele > pts[m].ele) m = i;
                cands.push({ label: 'Sommet', i: m });
            }
            cands.push({ label: 'Arrivée', i: n - 1 });

            const out = [];
            cands.forEach((c) => {
                const p = pts[c.i];
                const ele = track.hasEle ? p.ele : null;
                // Points quasi confondus (boucle) : on fusionne les libellés
                const twin = out.find((o) => haversine(o.lat, o.lng, p.lat, p.lng) < 300 &&
                    (o.ele === null || ele === null || Math.abs(o.ele - ele) < 50));
                if (twin) twin.label += ' / ' + c.label;
                else out.push({ label: c.label, lat: p.lat, lng: p.lng, ele });
            });
            return { mode: 'track', title: track.name, points: out };
        }

        if (!exploring && typeof lastFix !== 'undefined' && lastFix) {
            // Altitude GPS peu fiable : on laisse le modèle numérique de terrain la fournir
            return { mode: 'gps', title: 'Ma position', points: [{ label: 'Ma position', lat: lastFix.lat, lng: lastFix.lng, ele: null }] };
        }

        const c = map.getCenter();
        return { mode: 'center', title: 'Centre de la carte', points: [{ label: 'Centre de la carte', lat: c.lat, lng: c.lng, ele: null }] };
    }

    /* ---------- Requêtes ---------- */
    const coordParams = (points) => ({
        latitude: points.map((p) => p.lat.toFixed(3)).join(','),
        longitude: points.map((p) => p.lng.toFixed(3)).join(',')
    });

    // Retourne une altitude par point, ou null si on ne peut pas toutes les connaître
    async function resolveElevations(points) {
        if (points.every((p) => p.ele !== null)) return points.map((p) => Math.round(p.ele));
        try {
            const res = await Offline.fetchData('weather', ELEV_URL + '?' + new URLSearchParams(coordParams(points)).toString());
            if (!res.ok) throw new Error('elevation ' + res.status);
            const json = await res.json();
            const arr = json.elevation;
            if (!Array.isArray(arr) || arr.length !== points.length) throw new Error('elevation invalide');
            return points.map((p, i) => Math.round(p.ele !== null ? p.ele : arr[i]));
        } catch (e) {
            console.warn('Météo : altitude introuvable, altitude du modèle utilisée.', e);
            return null;
        }
    }

    async function fetchForecast(spec) {
        const points = spec.points;
        const elevs = await resolveElevations(points);
        const params = new URLSearchParams(Object.assign(coordParams(points), {
            hourly: HOURLY,
            timezone: 'auto',
            past_days: String(PAST_DAYS),
            forecast_days: String(FORECAST_DAYS),
            wind_speed_unit: 'kmh'
        }));
        if (elevs) params.set('elevation', elevs.join(','));

        const res = await Offline.fetchData('weather', API_URL + '?' + params.toString());
        if (!res.ok) throw new Error('Service météo indisponible (' + res.status + ')');
        const json = await res.json();
        const list = Array.isArray(json) ? json : [json];
        if (list.length !== points.length || !list.every((x) => x && x.hourly && Array.isArray(x.hourly.time))) {
            throw new Error('Réponse météo invalide');
        }

        return {
            mode: spec.mode,
            title: spec.title,
            offset: list[0].utc_offset_seconds || 0,
            // En-têtes ajoutés par offline.js : date d'enregistrement et indicateur « servi depuis le cache »
            fetchedAt: Number(res.headers.get('x-rando-fetched')) || Date.now(),
            offline: res.headers.get('x-rando-cache') === '1',
            points: points.map((p, i) => Object.assign({}, p, {
                ele: elevs ? elevs[i] : p.ele,
                place: placeCache[placeKey(p)] || null,
                modelEle: typeof list[i].elevation === 'number' ? list[i].elevation : null,
                hourly: list[i].hourly
            }))
        };
    }

    /* ---------- Nom du lieu ---------- */
    const placeCache = store.get(PLACE_KEY, {});      // "lat,lng" arrondis -> "Commune · Département"
    const placeKey = (p) => p.lat.toFixed(3) + ',' + p.lng.toFixed(3);
    let placeQueue = Promise.resolve();

    function describePlace(j) {
        const a = (j && j.address) || {};
        const town = a.village || a.town || a.city || a.municipality || a.hamlet || a.suburb ||
            (j && j.category === 'natural' ? j.name : null) || null;
        const area = a.county || a.state_district || null;
        const parts = [town, area].filter((v, i, arr) => v && arr.indexOf(v) === i);
        return parts.length ? parts.join(' · ') : null;
    }

    function rememberPlace(key, label) {
        placeCache[key] = label;
        const keys = Object.keys(placeCache);
        keys.slice(0, Math.max(0, keys.length - MAX_PLACES)).forEach((k) => { delete placeCache[k]; });
        store.set(PLACE_KEY, placeCache);
    }

    async function runPlaces(data) {
        let changed = false;
        for (const p of data.points) {
            const key = placeKey(p);
            if (placeCache[key]) {
                if (p.place !== placeCache[key]) { p.place = placeCache[key]; changed = true; }
                continue;
            }
            if (navigator.onLine === false) continue;
            try {
                const params = new URLSearchParams({
                    format: 'jsonv2', lat: p.lat.toFixed(3), lon: p.lng.toFixed(3),
                    zoom: '14', addressdetails: '1', 'accept-language': 'fr'
                });
                const res = await fetch(NOMINATIM_URL + '?' + params.toString());
                if (res.ok) {
                    const label = describePlace(await res.json());
                    if (label) { rememberPlace(key, label); p.place = label; changed = true; }
                }
            } catch (e) {
                console.warn('Météo : nom du lieu introuvable.', e);
            }
            await new Promise((r) => setTimeout(r, PLACE_DELAY_MS));   // 1 requête/s max
        }
        if (changed && state.data === data) render();
    }

    // Les requêtes de plusieurs chargements s'enchaînent : jamais deux en même temps
    function resolvePlaces(data) {
        placeQueue = placeQueue.then(() => runPlaces(data)).catch(() => {});
    }

    /* ---------- Alertes (6 h après l'heure choisie) ---------- */
    function computeAlerts(i) {
        const out = [];
        const pts = state.data.points;
        const to = i + WINDOW_H + 1;

        let gust = null, gustWho = '';
        let storm = false;
        let rain = null, rainWho = '';
        let fresh = null, freshWho = '';
        let hot = null, cold = null;

        pts.forEach((p) => {
            const g = maxOf(p, 'wind_gusts_10m', i, to);
            if (g !== null && (gust === null || g > gust)) { gust = g; gustWho = p.label; }
            const c = maxOf(p, 'weather_code', i, to);
            if (c !== null && c >= 95) storm = true;
            const r = sum(p, 'precipitation', i + 1, to);
            if (r !== null && (rain === null || r > rain)) { rain = r; rainWho = p.label; }
            const f = sum(p, 'snowfall', i - 23, i + 1);
            if (f !== null && (fresh === null || f > fresh)) { fresh = f; freshWho = p.label; }
            const t = maxOf(p, 'temperature_2m', i, to);
            if (t !== null && (hot === null || t > hot)) hot = t;
            const a = minOf(p, 'apparent_temperature', i, to);
            if (a !== null && (cold === null || a < cold)) cold = a;
        });

        if (storm) out.push('Risque d\'orage dans les ' + WINDOW_H + ' h : à éviter en crête et au sommet.');
        if (gust !== null && gust >= GUST_ALERT) out.push('Rafales jusqu\'à ' + num(gust) + ' km/h (' + gustWho + ').');
        if (rain !== null && rain >= RAIN_ALERT) out.push(num(rain, 1) + ' mm de précipitations en ' + WINDOW_H + ' h (' + rainWho + ').');
        if (hot !== null && hot >= HEAT_ALERT) out.push('Chaleur : jusqu\'à ' + num(hot) + ' °C. Prévois de l\'eau.');
        if (cold !== null && cold <= COLD_ALERT) out.push('Ressenti jusqu\'à ' + num(cold) + ' °C.');
        if (fresh !== null && fresh >= FRESH_SNOW_ALERT) {
            out.push('Neige fraîche importante (' + num(fresh) + ' cm en 24 h, ' + freshWho + ') : consulte le BERA avant de partir.');
        }

        // Isotherme 0 °C sous le point le plus haut (verglas, neige gelée)
        const withEle = pts.filter((p) => pointEle(p) !== null);
        if (withEle.length) {
            const top = withEle.reduce((a, b) => (pointEle(b) > pointEle(a) ? b : a));
            const fl = minOf(top, 'freezing_level_height', i, to);
            if (fl !== null && fl <= pointEle(top)) {
                out.push('Isotherme 0 °C vers ' + num(fl) + ' m : gel possible à ' + top.label + ' (' + num(pointEle(top)) + ' m).');
            }
        }
        return out;
    }

    /* ---------- Affichage ---------- */
    function renderCard(p, i) {
        const ele = pointEle(p);
        const box = el('div', 'weather-card');
        box.append(el('h3', '', p.label + (ele !== null ? ' · ' + num(ele) + ' m' : '')));
        if (p.place) { const pl = el('div', 'weather-place'); pl.innerHTML = icon('pin'); pl.append(el('span', '', p.place)); box.append(pl); }
        const sky = el('div', 'weather-sky');

        const w = wmo(h(p, 'weather_code', i));
        const fl = h(p, 'freezing_level_height', i);
        let flText = fl === null ? '–' : num(fl) + ' m';
        if (fl !== null && ele !== null) flText += fl > ele ? ' (au-dessus de ce point)' : ' (sous ce point : gel)';

        const depth = h(p, 'snow_depth', i);
        const s24 = sum(p, 'snowfall', i - 23, i + 1);
        const s72 = sum(p, 'snowfall', i - 71, i + 1);

        const rows = [
            ['Température', num(h(p, 'temperature_2m', i)) + ' °C (ressenti ' + num(h(p, 'apparent_temperature', i)) + ' °C)'],
            ['Vent', num(h(p, 'wind_speed_10m', i)) + ' km/h · rafales ' + num(h(p, 'wind_gusts_10m', i)) + ' km/h'],
            ['Pluie', num(h(p, 'precipitation', i), 1) + ' mm/h · ' + num(sum(p, 'precipitation', i + 1, i + WINDOW_H + 1), 1) + ' mm sur ' + WINDOW_H + ' h'],
            ['Isotherme 0 °C', flText],
            ['Neige au sol (modèle)', depth === null ? '–' : num(depth * 100) + ' cm'],
            ['Neige fraîche', num(s24) + ' cm / 24 h · ' + num(s72) + ' cm / 72 h']
        ];

        sky.innerHTML = wxIcon(w);
        sky.append(el('strong', '', num(h(p, 'temperature_2m', i)) + ' °C'), el('span', '', w.text));
        box.appendChild(sky);
        const list = el('ul', 'weather-rows');
        rows.forEach(([label, value]) => {
            const li = el('li');
            li.append(el('span', 'wr-label', label), el('span', 'wr-value', value));
            list.appendChild(li);
        });
        box.appendChild(list);
        return box;
    }

    function renderTable(p, i) {
        const table = el('table', 'weather-table');
        const head = el('tr');
        ['Heure', '', '°C', 'Vent (raf.)', 'Pluie', 'Neige'].forEach((t) => head.appendChild(el('th', '', t)));
        table.appendChild(head);

        const baseDay = p.hourly.time[i].slice(0, 10);
        for (let k = 0; k <= 12; k += 2) {
            const j = i + k;
            if (j >= p.hourly.time.length) break;
            const t = p.hourly.time[j];
            let label = t.slice(11, 13) + ' h';
            if (t.slice(0, 10) !== baseDay) {
                label = new Date(t.slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short' }) + ' ' + label;
            }
            const snow = h(p, 'snowfall', j);
            const tr = el('tr');
            [
                label,
                { html: wxIcon(wmo(h(p, 'weather_code', j))) },
                num(h(p, 'temperature_2m', j)),
                num(h(p, 'wind_speed_10m', j)) + ' (' + num(h(p, 'wind_gusts_10m', j)) + ')',
                num(h(p, 'precipitation', j), 1),
                snow && snow > 0 ? num(snow, 1) : '–'
            ].forEach((v) => {
                const td = el('td', '', typeof v === 'object' ? '' : v);
                if (typeof v === 'object') td.innerHTML = v.html;
                tr.appendChild(td);
            });
            table.appendChild(tr);
        }
        return table;
    }

    function fillSelectors() {
        const times = state.data.points[0].hourly.time;
        const today = todayKey();
        const days = Array.from(new Set(times.map((t) => t.slice(0, 10)))).filter((d) => d >= today);

        daySel.textContent = '';
        days.forEach((d, n) => {
            const o = el('option', '', n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain'
                : new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }));
            o.value = d;
            daySel.appendChild(o);
        });

        if (!days.includes(state.day)) { state.day = days[0]; state.hour = nowHour(); }
        daySel.value = state.day;
        hourSel.value = String(state.hour);
    }

    function renderStatus() {
        const d = state.data;
        const status = $('weather-status');
        if (!d) { status.textContent = ''; status.className = 'hint'; return; }
        const age = ago(Date.now() - d.fetchedAt);
        if (d.offline) {
            status.textContent = 'Hors-ligne : prévision enregistrée ' + age + '.';
            status.className = 'hint weather-warn';
        } else {
            status.textContent = 'Mis à jour ' + age + '.';
            status.className = 'hint';
        }
    }

    function render() {
        const d = state.data;
        const body = $('weather-body'), chips = $('weather-chips'), alerts = $('weather-alerts');
        body.textContent = ''; chips.textContent = ''; alerts.textContent = '';
        if (!d) return;

        const n = d.points.length;
        $('weather-where').textContent = d.title + (n > 1 ? ' · ' + n + ' points' : '');
        if (state.point >= n) state.point = 0;
        renderStatus();

        const i = indexFor(state.day, state.hour);
        if (i < 0) {
            body.appendChild(el('p', 'empty', 'Cette heure n\'est pas dans les données disponibles.'));
            return;
        }

        computeAlerts(i).forEach((msg) => alerts.appendChild(el('div', 'weather-alert', msg)));

        if (n > 1) {
            d.points.forEach((p, k) => {
                const chip = el('button', 'chip', p.label);
                chip.type = 'button';
                chip.dataset.pt = String(k);
                chip.setAttribute('aria-pressed', String(k === state.point));
                chip.addEventListener('click', () => { state.point = k; render(); });
                chips.appendChild(chip);
            });
        }

        const p = d.points[state.point];
        body.append(renderCard(p, i), renderTable(p, i));
    }

    /* ---------- Chargement ---------- */
    async function load(force) {
        if (state.loading) return;
        const spec = buildPoints();
        const sig = spec.points.map((p) => p.lat.toFixed(3) + ',' + p.lng.toFixed(3)).join('|');

        if (!force && state.data && state.sig === sig && !state.data.offline &&
            Date.now() - state.data.fetchedAt < MAX_AGE_MS) {
            render();
            return;
        }

        state.loading = true;
        $('weather-where').textContent = 'Chargement…';
        try {
            const data = await fetchForecast(spec);
            if (state.sig !== sig) state.point = 0;
            state.data = data;
            state.sig = sig;
            fillSelectors();
            render();
            resolvePlaces(data);
        } catch (err) {
            console.warn('Météo :', err);
            const msg = navigator.onLine === false
                ? 'Pas de réseau et aucune prévision enregistrée pour ce lieu.'
                : 'Météo indisponible pour le moment. Réessaie dans un instant.';
            if (state.data && state.sig === sig) {
                render();
                toast(msg);
            } else {
                state.data = null;
                render();
                $('weather-where').textContent = '';
                $('weather-body').appendChild(el('p', 'empty', msg));
            }
        } finally {
            state.loading = false;
        }
    }

    /* ---------- Branchements ---------- */
    for (let hr = 0; hr < 24; hr++) {
        const o = el('option', '', pad2(hr) + ' h');
        o.value = String(hr);
        hourSel.appendChild(o);
    }

    $('weather-btn').addEventListener('click', () => {
        closePanel('menu-panel');
        openPanel('weather-panel');
        load(false);
    });
    $('weather-refresh').addEventListener('click', () => load(true));
    daySel.addEventListener('change', () => { state.day = daySel.value; render(); });
    hourSel.addEventListener('change', () => { state.hour = Number(hourSel.value); render(); });

})();