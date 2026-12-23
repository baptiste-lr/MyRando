/* =====================================================================
   ONGLET « SORTIES » : suivi statistique de toutes les sorties
   Chargé APRÈS app.js et explore.js : réutilise db, $, store, toast, icon, ICONS,
   haversine, computeElevation, movingAverage, buildTrack, displayTrack, saveGpx,
   shareGpx, fetchTile, NATIVE...
   - Sources : enregistrements du téléphone, fichiers FIT / GPX de la montre.
   - Doublons : une sortie montre qui chevauche une sortie téléphone la remplace.
   - D+ des sorties téléphone : recalculé avec l'altitude IGN (RGE ALTI) quand le réseau
     est disponible ; la montre garde son altitude barométrique.
   ===================================================================== */
(function () {
    'use strict';

    /* ---------- Activités ---------- */
    const ACTIVITIES = {
        rando: { label: 'Randonnée', color: '#2f9e44', path: '<path d="M3 20 9.5 8l4 7 2.5-4L21 20Z"/>' },
        trail: { label: 'Trail', color: '#e8590c', path: '<path d="M13 3 6 13h5l-1 8 7-11h-5l1-7Z"/>' },
        ski: { label: 'Ski de rando', color: '#1c7ed6', path: '<path d="M3 17 19 7M6 21 21 11"/><circle cx="18" cy="4" r="1.6"/>' },
        alpi: { label: 'Alpinisme', color: '#7048e8', path: '<path d="M3 20 10 8l3.5 5.5L16 10l5 10Z"/><path d="M10 8V3.5l4 1.6L10 6.6"/>' },
        autre: { label: 'Autre', color: '#868e96', path: '<circle cx="12" cy="12" r="7"/>' }
    };
    Object.keys(ACTIVITIES).forEach((k) => { ICONS['act-' + k] = ACTIVITIES[k].path; });
    Object.assign(ICONS, {
        upload: '<path d="M12 20V9"/><path d="m7 14 5-5 5 5"/><path d="M5 4h14"/>',
        watch: '<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6V3h6v3M9 18v3h6v-3"/>',
        phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
        pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
        trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 21h8M9 17h6"/>'
    });
    const actOf = (e) => ACTIVITIES[e.activity] ? e.activity : 'rando';
    const actIcon = (k, cls = 'ico') => icon('act-' + k, cls);

    /* ---------- Formats ---------- */
    const fmtDist = (m) => m >= 100000 ? Math.round(m / 1000) + ' km' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
    const fmtInt = (n) => Math.round(n).toLocaleString('fr-FR');
    function fmtDur(ms) {
        const min = Math.round(ms / 60000);
        const h = Math.floor(min / 60), m = min % 60;
        return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
    }
    const fmtDate = (t) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

    /* =====================================================================
       LECTEUR FIT (format des montres Suunto, Garmin, Coros...)
       ===================================================================== */
    const FIT_EPOCH = 631065600;    // 31/12/1989 00:00 UTC, en secondes Unix
    const BASE = {               // type de base -> [taille, lecture, valeur invalide]
        0x00: [1, 'Uint8', 0xFF], 0x01: [1, 'Int8', 0x7F], 0x02: [1, 'Uint8', 0xFF],
        0x83: [2, 'Int16', 0x7FFF], 0x84: [2, 'Uint16', 0xFFFF], 0x85: [4, 'Int32', 0x7FFFFFFF],
        0x86: [4, 'Uint32', 0xFFFFFFFF], 0x88: [4, 'Float32', null], 0x89: [8, 'Float64', null],
        0x0A: [1, 'Uint8', 0], 0x8B: [2, 'Uint16', 0], 0x8C: [4, 'Uint32', 0], 0x0D: [1, 'Uint8', 0xFF]
    };

    function parseFit(buffer) {
        const dv = new DataView(buffer);
        if (dv.byteLength < 12) throw new Error('Fichier FIT trop court');
        const headerSize = dv.getUint8(0);
        const dataSize = dv.getUint32(4, true);
        const sig = String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11));
        if (sig !== '.FIT') throw new Error('Ce fichier n\'est pas un FIT valide');
        const end = Math.min(dv.byteLength, headerSize + dataSize);
        const defs = {};
        const out = { records: [], sessions: [], sport: null };
        let pos = headerSize, lastTs = 0;

        function readMsg(def, ts) {
            if (!def) throw new Error('FIT illisible (définition manquante)');
            const msg = {};
            for (const f of def.fields) {
                const bt = BASE[f.type];
                if (bt && f.size === bt[0]) {
                    const v = bt[1] === 'Uint8' || bt[1] === 'Int8' ? dv['get' + bt[1]](pos) : dv['get' + bt[1]](pos, def.little);
                    if (v !== bt[2] && !(bt[1].startsWith('Float') && !Number.isFinite(v))) msg[f.num] = v;
                } else if (f.type === 0x07) {           // chaîne de caractères (UTF-8)
                    const bytes = new Uint8Array(dv.buffer, dv.byteOffset + pos, f.size);
                    const zero = bytes.indexOf(0);
                    msg[f.num] = new TextDecoder('utf-8').decode(zero >= 0 ? bytes.subarray(0, zero) : bytes);
                }
                pos += f.size;
            }
            pos += def.devSize;                          // champs « développeur » : ignorés
            if (msg[253] !== undefined) lastTs = msg[253];
            else if (ts !== null) msg[253] = ts;
            if (def.global === 20) out.records.push(msg);
            else if (def.global === 18) out.sessions.push(msg);
            else if (def.global === 12 && !out.sport) out.sport = msg;
        }

        while (pos < end) {
            const h = dv.getUint8(pos++);
            if (h & 0x80) {                              // en-tête à horodatage compressé
                const local = (h >> 5) & 0x03, offset = h & 0x1F;
                let ts = (lastTs & ~0x1F) + offset;
                if (offset < (lastTs & 0x1F)) ts += 0x20;
                lastTs = ts;
                readMsg(defs[local], ts);
            } else if (h & 0x40) {                       // message de définition
                const local = h & 0x0F, hasDev = !!(h & 0x20);
                pos++;                                   // réservé
                const little = dv.getUint8(pos++) === 0;
                const global = dv.getUint16(pos, little); pos += 2;
                const nf = dv.getUint8(pos++);
                const fields = [];
                for (let i = 0; i < nf; i++) { fields.push({ num: dv.getUint8(pos), size: dv.getUint8(pos + 1), type: dv.getUint8(pos + 2) }); pos += 3; }
                let devSize = 0;
                if (hasDev) { const nd = dv.getUint8(pos++); for (let i = 0; i < nd; i++) { devSize += dv.getUint8(pos + 1); pos += 3; } }
                defs[local] = { global, little, fields, devSize };
            } else {
                readMsg(defs[h & 0x0F], null);
            }
        }
        return out;
    }

    const SEMI = 180 / 2 ** 31;
    function fitActivity(sport, sub) {
        if (sport === 1) return 'trail';                                // course à pied (dont trail)
        if (sport === 12 || sport === 13 || sport === 14) return 'ski';   // ski (dont randonnée à ski)
        if (sport === 16) return 'alpi';                                  // alpinisme
        if (sport === 11 || sport === 17 || sport === 35) return 'rando'; // marche, randonnée, raquettes
        return null;
    }

    /* Transforme un FIT en sortie. Les points à la seconde sont allégés (≥ 3 m ou 10 s d'écart). */
    function entryFromFit(fit, fileName) {
        const raw = fit.records.filter((r) => r[0] !== undefined && r[1] !== undefined && r[253] !== undefined);
        if (raw.length < 2) throw new Error('Pas de trace GPS dans ce fichier FIT');
        const points = [];
        let hrSum = 0, hrN = 0, hrMax = 0;
        raw.forEach((r) => {
            const alt = r[78] !== undefined ? r[78] / 5 - 500 : (r[2] !== undefined ? r[2] / 5 - 500 : null);
            const p = { lat: r[0] * SEMI, lng: r[1] * SEMI, alt: alt === null ? null : Math.round(alt * 10) / 10, t: (r[253] + FIT_EPOCH) * 1000 };
            if (r[3] !== undefined) { p.hr = r[3]; hrSum += r[3]; hrN++; if (r[3] > hrMax) hrMax = r[3]; }
            const last = points[points.length - 1];
            if (last && last.t - p.t >= 0) return;
            if (last && p.t - last.t > 300000) p.gap = true;                  // pause de plus de 5 min : nouveau segment
            if (!last || p.gap || haversine(last.lat, last.lng, p.lat, p.lng) >= 3 || p.t - last.t >= 10000) points.push(p);
        });
        const s = fit.sessions[0] || {};
        const sport = s[5] !== undefined ? s[5] : (fit.sport && fit.sport[0]);
        const sub = s[6] !== undefined ? s[6] : (fit.sport && fit.sport[1]);
        const stats = computeElevation(points.map((p) => p.alt));
        const dist = s[9] !== undefined ? s[9] / 100 : pathLength(points);
        const startedAt = points[0].t;
        const entry = {
            id: startedAt,
            startedAt,
            endT: points[points.length - 1].t,
            name: (fit.sport && fit.sport[3]) ? `${fit.sport[3]} du ${new Date(startedAt).toLocaleDateString('fr-FR')}` : 'Sortie du ' + new Date(startedAt).toLocaleDateString('fr-FR'),
            points,
            dist,
            // D+ / D- : totaux calculés par la montre (altimètre barométrique), sinon recalculés
            gain: s[22] !== undefined ? s[22] : (stats ? stats.gain : 0),
            loss: s[23] !== undefined ? s[23] : (stats ? stats.loss : 0),
            durationMs: s[8] !== undefined ? s[8] : (points[points.length - 1].t - startedAt),
            activity: fitActivity(sport, sub) || store.get('lastActivity', 'rando'),
            device: 'watch',
            eleSource: 'baro',
            hr: hrN ? { avg: Math.round(hrSum / hrN), max: hrMax } : null,
            fileName
        };
        if (s[16] !== undefined && entry.hr) entry.hr.avg = s[16];
        if (s[17] !== undefined && entry.hr) entry.hr.max = s[17];
        return entry;
    }

    function pathLength(points) {
        let d = 0;
        for (let i = 1; i < points.length; i++) if (!points[i].gap) d += haversine(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
        return d;
    }

    /* GPX horodaté (exporté d'une montre ou d'une autre appli) -> sortie */
    function entryFromGpx(text, fileName) {
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX invalide');
        const creator = (doc.documentElement.getAttribute('creator') || '').toLowerCase();
        const points = [];
        Array.from(doc.getElementsByTagName('trkseg')).forEach((seg, si) => {
            Array.from(seg.getElementsByTagName('trkpt')).forEach((n, i) => {
                const timeN = n.getElementsByTagName('time')[0];
                const t = timeN ? Date.parse(timeN.textContent) : NaN;
                const eleN = n.getElementsByTagName('ele')[0];
                const ele = eleN ? parseFloat(eleN.textContent) : NaN;
                const hrN = n.getElementsByTagNameNS('*', 'hr')[0];
                const p = { lat: parseFloat(n.getAttribute('lat')), lng: parseFloat(n.getAttribute('lon')), alt: Number.isFinite(ele) ? ele : null, t };
                if (hrN) p.hr = parseInt(hrN.textContent, 10);
                if (si > 0 && i === 0) p.gap = true;
                if (Number.isFinite(p.lat) && Number.isFinite(p.lng) && Number.isFinite(t)) points.push(p);
            });
        });
        if (points.length < 2) throw new Error('Ce GPX n\'a pas d\'heures de passage : ce n\'est pas une sortie enregistrée. Pour suivre un itinéraire, utilise Menu > Importer un GPX.');
        points.sort((a, b) => a.t - b.t);
        const stats = computeElevation(points.map((p) => p.alt));
        const startedAt = points[0].t;
        const isWatch = /suunto|garmin|coros|polar/.test(creator);
        const isMyRando = /myrando|mon app rando/.test(creator);
        const nameN = doc.getElementsByTagName('name')[0];
        return {
            id: startedAt, startedAt, endT: points[points.length - 1].t,
            name: (nameN && nameN.textContent.trim()) || 'Sortie du ' + new Date(startedAt).toLocaleDateString('fr-FR'),
            points, dist: pathLength(points),
            gain: stats ? stats.gain : 0, loss: stats ? stats.loss : 0,
            durationMs: points[points.length - 1].t - startedAt,
            activity: store.get('lastActivity', 'rando'),
            device: isWatch ? 'watch' : (isMyRando ? 'phone' : 'import'),
            eleSource: isWatch ? 'baro' : 'gps',
            hr: null, fileName
        };
    }

    /* =====================================================================
       DOUBLONS : même sortie enregistrée par la montre et par le téléphone
       Deux sorties se recouvrent si leurs horaires se chevauchent sur plus de la moitié
       de la plus courte. La montre est gardée (altimètre barométrique, GPS plus précis).
       ===================================================================== */
    const startOf = (e) => e.startedAt;
    const endOf = (e) => e.endT || (e.points && e.points.length ? e.points[e.points.length - 1].t : e.startedAt + (e.durationMs || 0));
    function overlaps(a, b) {
        const o = Math.min(endOf(a), endOf(b)) - Math.max(startOf(a), startOf(b));
        const shortest = Math.min(endOf(a) - startOf(a), endOf(b) - startOf(b));
        return o > 0 && shortest > 0 && o / shortest > 0.5;
    }

    /* Ajoute une sortie importée. Renvoie 'added' | 'merged' | 'duplicate'. */
    async function addImported(entry) {
        const all = (await safe(() => db.historyAll(), [])) || [];
        const same = all.filter((e) => overlaps(e, entry));
        if (same.some((e) => e.device === 'watch' || (e.device === entry.device && entry.device !== 'phone'))) return 'duplicate';
        let merged = false;
        if (entry.device === 'watch') {
            for (const ph of same) {
                // On garde le nom et l'activité choisis sur le téléphone
                if (ph.name && !/^Sortie du /.test(ph.name)) entry.name = ph.name;
                if (ph.activity) entry.activity = ph.activity;
                entry.mergedFrom = { id: ph.id, dist: ph.dist, gain: ph.gain };
                await safe(() => db.historyDel(ph.id));
                merged = true;
            }
        } else if (same.length) return 'duplicate';
        while (all.some((e) => e.id === entry.id)) entry.id++;
        await db.historyPut(entry);
        return merged ? 'merged' : 'added';
    }

    async function importFiles(files) {
        const res = { added: 0, merged: 0, duplicate: 0, errors: [] };
        let lastId = null;
        for (const f of files) {
            try {
                const entry = /\.fit$/i.test(f.name)
                    ? entryFromFit(parseFit(await f.arrayBuffer()), f.name)
                    : entryFromGpx(await f.text(), f.name);
                const r = await addImported(entry);
                res[r]++;
                if (r !== 'duplicate') lastId = entry.id;
            } catch (e) {
                res.errors.push(f.name + ' : ' + e.message);
            }
        }
        const parts = [];
        if (res.added) parts.push(`${res.added} sortie(s) importée(s)`);
        if (res.merged) parts.push(`${res.merged} fusionnée(s) avec la sortie du téléphone (la montre est gardée)`);
        if (res.duplicate) parts.push(`${res.duplicate} déjà présente(s)`);
        if (res.errors.length) parts.push(res.errors.join(' · '));
        toast(parts.join('. ') || 'Aucun fichier importé.', 7000);
        await render();
        if (lastId && files.length === 1) openDetail(lastId);
        return res;
    }

    /* Appelée par app.js juste après la sauvegarde d'un enregistrement du téléphone */
    async function afterRecording(entry) {
        const all = (await safe(() => db.historyAll(), [])) || [];
        const watch = all.find((e) => e.id !== entry.id && e.device === 'watch' && overlaps(e, entry));
        if (watch) {
            await safe(() => db.historyDel(entry.id));
            toast('Cette sortie est déjà importée depuis la montre : on garde celle de la montre.', 6000);
            setPage('sorties');
            openDetail(watch.id);
            return;
        }
        setPage('sorties');
        await openDetail(entry.id);
        correctElevation(entry.id);          // en tâche de fond, si le réseau le permet
    }

    /* =====================================================================
       D+ RÉEL DES SORTIES DU TÉLÉPHONE : altitude IGN (RGE ALTI)
       L'altitude GPS d'un téléphone varie de ±10-20 m : sur une journée, ça gonfle le D+.
       ===================================================================== */
    const ALTI_URL = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';
    const ALTI_BATCH = 100;

    async function getJson(url) {
        try {
            const r = await fetch(url);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return await r.json();
        } catch (e) {
            if (NATIVE && NATIVE.CapacitorHttp) {
                const r = await NATIVE.CapacitorHttp.get({ url, responseType: 'json' });
                if (r.status >= 200 && r.status < 300) return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
            }
            throw e;
        }
    }

    async function ignAltitudes(points) {
        const out = new Array(points.length).fill(null);
        for (let i = 0; i < points.length; i += ALTI_BATCH) {
            const part = points.slice(i, i + ALTI_BATCH);
            const url = ALTI_URL + '?resource=ign_rge_alti_wld&zonly=true&delimiter=|' +
                '&lon=' + part.map((p) => p.lng.toFixed(6)).join('|') +
                '&lat=' + part.map((p) => p.lat.toFixed(6)).join('|');
            const json = await getJson(url);
            const z = (json && json.elevations) || [];
            z.forEach((v, j) => {
                const val = typeof v === 'number' ? v : (v && typeof v.z === 'number' ? v.z : null);
                out[i + j] = val !== null && val > -1000 ? val : null;
            });
        }
        return out;
    }

    async function correctElevation(id, { manual = false } = {}) {
        if (navigator.onLine === false) { if (manual) toast('Pas de réseau : réessaie plus tard.'); return false; }
        const entry = await safe(() => getEntry(id));
        if (!entry || entry.device === 'watch' || entry.eleSource === 'ign') return false;
        try {
            const alts = await ignAltitudes(entry.points);
            if (alts.filter((a) => a !== null).length < entry.points.length * 0.8) throw new Error('altitudes incomplètes');
            const stats = computeElevation(alts);
            entry.gpsGain = entry.gain; entry.gpsLoss = entry.loss;
            entry.points.forEach((p, i) => { p.altGps = p.alt; if (alts[i] !== null) p.alt = Math.round(alts[i] * 10) / 10; });
            entry.gain = stats.gain; entry.loss = stats.loss; entry.eleSource = 'ign';
            await db.historyPut(entry);
            statsCache.delete(id);
            if (manual) toast(`D+ recalculé avec l'altitude IGN : +${Math.round(entry.gain)} m (GPS : +${Math.round(entry.gpsGain)} m).`, 6000);
            await render();
            if (detailId === id) openDetail(id);
            return true;
        } catch (e) {
            console.warn('Altitude IGN', e);
            if (manual) toast('Altitude IGN indisponible pour le moment. Le D+ reste celui du GPS.', 6000);
            return false;
        }
    }

    /* =====================================================================
       STATISTIQUES D'UNE SORTIE
       ===================================================================== */
    const statsCache = new Map();
    function entryStats(e) {
        const key = e.id + ':' + e.points.length + ':' + e.eleSource + ':' + e.gain;
        const c = statsCache.get(e.id);
        if (c && c.key === key) return c;
        const pts = e.points;
        const eles = movingAverage(pts.map((p) => (p.alt === null || p.alt === undefined ? NaN : p.alt)).map((v, i, a) => {
            if (Number.isFinite(v)) return v;
            for (let j = i - 1; j >= 0; j--) if (Number.isFinite(a[j])) return a[j];
            for (let j = i + 1; j < a.length; j++) if (Number.isFinite(a[j])) return a[j];
            return 0;
        }), 3);
        let moving = 0, climbMs = 0, climbM = 0, maxAlt = -Infinity, minAlt = Infinity;
        const hasAlt = pts.some((p) => Number.isFinite(p.alt));
        for (let i = 0; i < pts.length; i++) {
            if (hasAlt && Number.isFinite(pts[i].alt)) { maxAlt = Math.max(maxAlt, pts[i].alt); minAlt = Math.min(minAlt, pts[i].alt); }
            if (!i || pts[i].gap) continue;
            const dt = (pts[i].t - pts[i - 1].t) / 1000;
            const d = haversine(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
            const dz = eles[i] - eles[i - 1];
            if (dt > 0 && dt < 600 && (d / dt > 0.3 || Math.abs(dz) / dt > 0.05)) {   // en mouvement (ou en montée raide)
                moving += dt;
                if (dz > 0) { climbMs += dt * 1000; climbM += dz; }
            }
        }
        const total = Math.max(0, endOf(e) - e.startedAt);
        const s = {
            key,
            total,
            moving: moving * 1000,
            speed: moving > 0 ? e.dist / moving * 3.6 : 0,
            vam: climbMs > 600000 ? climbM / (climbMs / 3600000) : null,
            maxAlt: hasAlt ? maxAlt : null,
            minAlt: hasAlt ? minAlt : null
        };
        statsCache.set(e.id, s);
        return s;
    }

    /* =====================================================================
       PAGE « SORTIES »
       ===================================================================== */
    const page = $('sorties-page');
    let filter = store.get('sortiesFilter', 'all');
    let period = store.get('sortiesPeriod', 'month');
    let metric = 'dist';
    let chart = null, detailChart = null;
    let entriesCache = [];

    async function getEntry(id) { return ((await db.historyAll()) || []).find((e) => e.id === id); }
    const visible = () => entriesCache.filter((e) => filter === 'all' || actOf(e) === filter);

    /* Périodes : semaine (lundi), mois, année */
    function periodStart(t, p) {
        const d = new Date(t);
        if (p === 'week') { const day = (d.getDay() + 6) % 7; return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day).getTime(); }
        if (p === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
        return new Date(d.getFullYear(), 0, 1).getTime();
    }
    function shift(t, p, n) {
        const d = new Date(t);
        if (p === 'week') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n).getTime();
        if (p === 'month') return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
        return new Date(d.getFullYear() + n, 0, 1).getTime();
    }
    function periodLabel(t, p) {
        const d = new Date(t);
        if (p === 'week') return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
        if (p === 'month') return d.toLocaleDateString('fr-FR', { month: 'short' });
        return String(d.getFullYear());
    }

    function totals(list) {
        return list.reduce((s, e) => {
            s.n++; s.dist += e.dist || 0; s.gain += e.gain || 0; s.time += e.durationMs || 0;
            return s;
        }, { n: 0, dist: 0, gain: 0, time: 0 });
    }

    function renderFilters() {
        const box = $('sp-filters');
        box.textContent = '';
        const make = (key, label, ico) => {
            const b = el('button', 'sp-chip');
            b.setAttribute('aria-pressed', String(filter === key));
            if (ico) b.innerHTML = ico;
            b.append(el('span', '', label));
            if (key !== 'all') b.style.setProperty('--act', ACTIVITIES[key].color);
            b.addEventListener('click', () => { filter = key; store.set('sortiesFilter', key); render(); });
            box.appendChild(b);
        };
        make('all', 'Tout');
        Object.keys(ACTIVITIES).forEach((k) => {
            if (k === 'autre' && !entriesCache.some((e) => actOf(e) === 'autre')) return;
            make(k, ACTIVITIES[k].label, actIcon(k));
        });
        document.querySelectorAll('#sp-period button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === period)));
        document.querySelectorAll('#sp-metric button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === metric)));
    }

    function renderSummary(list) {
        const now = Date.now();
        const cur = period === 'all' ? list : list.filter((e) => e.startedAt >= periodStart(now, period));
        const t = totals(cur);
        $('sp-sum-title').textContent = { week: 'Cette semaine', month: 'Ce mois-ci', year: 'Cette année', all: 'Depuis le début' }[period];
        const box = $('sp-summary');
        box.textContent = '';
        [['Sorties', fmtInt(t.n)], ['Distance', fmtDist(t.dist)], ['Dénivelé +', fmtInt(t.gain) + ' m'], ['Temps', fmtDur(t.time)]]
            .forEach(([l, v]) => { const c = el('div', 'sp-kpi'); c.append(el('strong', '', v), el('span', '', l)); box.appendChild(c); });
    }

    function renderChart(list) {
        const p = period === 'all' ? 'year' : period;
        const n = p === 'year' ? 6 : 12;
        const first = shift(periodStart(Date.now(), p), p, -(n - 1));
        const labels = [], values = [];
        for (let i = 0; i < n; i++) {
            const a = shift(first, p, i), b = shift(first, p, i + 1);
            const part = list.filter((e) => e.startedAt >= a && e.startedAt < b);
            const t = totals(part);
            labels.push(periodLabel(a, p));
            values.push(metric === 'dist' ? +(t.dist / 1000).toFixed(1) : metric === 'gain' ? Math.round(t.gain) : +(t.time / 3600000).toFixed(1));
        }
        const color = filter === 'all' ? '#fc5200' : ACTIVITIES[filter].color;
        const unit = { dist: ' km', gain: ' m', time: ' h' }[metric];
        if (chart) chart.destroy();
        chart = new Chart($('sp-chart').getContext('2d'), {
            type: 'bar',
            data: { labels, datasets: [{ data: values, backgroundColor: values.map((_, i) => i === n - 1 ? color : color + '88'), borderRadius: 4, maxBarThickness: 26 }] },
            options: {
                responsive: true, maintainAspectRatio: false, animation: false, locale: 'fr-FR',
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => c.parsed.y.toLocaleString('fr-FR') + unit } } },
                scales: {
                    x: { grid: { display: false }, ticks: { font: { size: 10 }, color: cssVar('--muted'), maxRotation: 0, autoSkip: true } },
                    y: { beginAtZero: true, grid: { color: cssVar('--border') }, border: { display: false }, ticks: { font: { size: 10 }, color: cssVar('--muted'), maxTicksLimit: 4 } }
                }
            }
        });
    }

    function renderRecords(list) {
        const box = $('sp-records');
        box.textContent = '';
        if (!list.length) { box.parentElement.hidden = true; return; }
        box.parentElement.hidden = false;
        const best = (fn) => list.reduce((b, e) => (fn(e) > fn(b) ? e : b), list[0]);
        const rows = [
            ['Plus longue distance', best((e) => e.dist || 0), (e) => fmtDist(e.dist)],
            ['Plus gros dénivelé', best((e) => e.gain || 0), (e) => fmtInt(e.gain) + ' m'],
            ['Plus haute altitude', best((e) => entryStats(e).maxAlt || 0), (e) => entryStats(e).maxAlt !== null ? fmtInt(entryStats(e).maxAlt) + ' m' : '–'],
            ['Plus longue durée', best((e) => e.durationMs || 0), (e) => fmtDur(e.durationMs)]
        ];
        rows.forEach(([label, e, val]) => {
            const r = el('button', 'sp-record');
            const left = el('div');
            left.append(el('span', 'sp-record-label', label), el('span', 'sp-record-name', e.name));
            r.append(left, el('strong', '', val(e)));
            r.addEventListener('click', () => openDetail(e.id));
            box.appendChild(r);
        });
    }

    /* Mini-carte : la trace dessinée en SVG (projection Mercator) */
    function miniMap(e, w, h, stroke = 2.5) {
        const pts = e.points;
        const step = Math.max(1, Math.floor(pts.length / 150));
        const xy = [];
        for (let i = 0; i < pts.length; i += step) xy.push([lon2xf(pts[i].lng, 0), lat2yf(pts[i].lat, 0)]);
        const last = pts[pts.length - 1];
        xy.push([lon2xf(last.lng, 0), lat2yf(last.lat, 0)]);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        xy.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
        const pad = 6, k = Math.min((w - 2 * pad) / ((x1 - x0) || 1e-9), (h - 2 * pad) / ((y1 - y0) || 1e-9));
        const ox = (w - (x1 - x0) * k) / 2, oy = (h - (y1 - y0) * k) / 2;
        const d = xy.map(([x, y], i) => (i ? 'L' : 'M') + ((x - x0) * k + ox).toFixed(1) + ' ' + ((y - y0) * k + oy).toFixed(1)).join('');
        const color = ACTIVITIES[actOf(e)].color;
        const [sx, sy] = [((xy[0][0] - x0) * k + ox).toFixed(1), ((xy[0][1] - y0) * k + oy).toFixed(1)];
        return `<svg viewBox="0 0 ${w} ${h}" class="sp-mini" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${sx}" cy="${sy}" r="${stroke + 0.8}" fill="#fff" stroke="${color}" stroke-width="1.5"/></svg>`;
    }

    function deviceBadge(e) {
        if (e.device === 'watch') return icon('watch', 'ico sp-dev') ;
        if (e.device === 'import') return icon('upload', 'ico sp-dev');
        return icon('phone', 'ico sp-dev');
    }

    function renderList(list) {
        const box = $('sp-list');
        box.textContent = '';
        if (!list.length) {
            box.appendChild(el('p', 'sp-empty', entriesCache.length
                ? 'Aucune sortie pour cette activité.'
                : 'Aucune sortie pour l\'instant. Enregistre une sortie depuis « Ma trace » ou importe un fichier de ta montre (FIT ou GPX).'));
            return;
        }
        let month = '';
        list.forEach((e) => {
            const m = new Date(e.startedAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
            if (m !== month) { month = m; box.appendChild(el('h3', 'sp-month', m.charAt(0).toUpperCase() + m.slice(1))); }
            const card = el('button', 'sp-card');
            card.style.setProperty('--act', ACTIVITIES[actOf(e)].color);
            const thumb = el('div', 'sp-thumb');
            thumb.innerHTML = miniMap(e, 72, 72);
            const body = el('div', 'sp-card-body');
            const top = el('div', 'sp-card-top');
            const act = el('span', 'sp-act');
            act.innerHTML = actIcon(actOf(e)) + deviceBadge(e);
            top.append(el('strong', 'sp-card-title', e.name), act);
            const date = el('span', 'sp-card-date', fmtDate(e.startedAt) + ' · ' + ACTIVITIES[actOf(e)].label);
            const nums = el('div', 'sp-card-nums');
            [[fmtDist(e.dist), 'Distance'], ['+' + fmtInt(e.gain) + ' m', 'D+'], [fmtDur(e.durationMs), 'Durée']].forEach(([v, l]) => {
                const c = el('div'); c.append(el('strong', '', v), el('span', '', l)); nums.appendChild(c);
            });
            body.append(top, date, nums);
            card.append(thumb, body);
            card.addEventListener('click', () => openDetail(e.id));
            box.appendChild(card);
        });
    }

    async function render() {
        entriesCache = ((await safe(() => db.historyAll(), [])) || []).filter((e) => e.points && e.points.length > 1);
        entriesCache.sort((a, b) => b.startedAt - a.startedAt);
        const list = visible();
        renderFilters();
        renderSummary(list);
        if (document.body.dataset.page === 'sorties') renderChart(list);
        renderRecords(list);
        renderList(list);
    }

    /* =====================================================================
       FICHE D'UNE SORTIE
       ===================================================================== */
    let detailId = null;

    async function openDetail(id) {
        const e = await safe(() => getEntry(id));
        if (!e) return;
        detailId = id;
        const s = entryStats(e);
        const card = $('sd-content');
        card.textContent = '';

        // En-tête : carte + titre modifiable
        const map = el('div', 'sd-map');
        map.innerHTML = miniMap(e, 360, 170, 3.5);
        const titleRow = el('div', 'sd-title-row');
        const title = el('input', 'sd-title');
        title.value = e.name;
        title.setAttribute('aria-label', 'Nom de la sortie');
        title.addEventListener('change', async () => {
            const cur = await getEntry(id);
            cur.name = title.value.trim() || cur.name;
            await db.historyPut(cur);
            render();
        });
        const pen = el('span', 'sd-pen'); pen.innerHTML = icon('pencil');
        titleRow.append(title, pen);
        const sub = el('div', 'sd-sub');
        sub.innerHTML = deviceBadge(e);
        sub.append(el('span', '', fmtDate(e.startedAt) + ' · ' + new Date(e.startedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) +
            ' · ' + (e.device === 'watch' ? 'Montre' : e.device === 'import' ? 'Importée' : 'Téléphone')));

        // Activité
        const acts = el('div', 'sd-acts');
        Object.keys(ACTIVITIES).forEach((k) => {
            const b = el('button', 'sp-chip');
            b.style.setProperty('--act', ACTIVITIES[k].color);
            b.setAttribute('aria-pressed', String(actOf(e) === k));
            b.innerHTML = actIcon(k);
            b.append(el('span', '', ACTIVITIES[k].label));
            b.addEventListener('click', async () => {
                const cur = await getEntry(id);
                cur.activity = k;
                store.set('lastActivity', k);
                await db.historyPut(cur);
                await render();
                openDetail(id);
            });
            acts.appendChild(b);
        });

        // Chiffres
        const grid = el('div', 'sd-grid');
        const eleNote = e.eleSource === 'ign' ? 'altitude IGN' : e.eleSource === 'baro' ? 'baromètre' : 'GPS';
        const rows = [
            ['Distance', fmtDist(e.dist)],
            ['Dénivelé +', '+' + fmtInt(e.gain) + ' m', eleNote],
            ['Dénivelé −', '−' + fmtInt(e.loss || 0) + ' m'],
            ['Durée totale', fmtDur(s.total)],
            ['En mouvement', fmtDur(s.moving)],
            ['Vitesse moy.', s.speed.toFixed(1).replace('.', ',') + ' km/h', 'en mouvement'],
            ['Vitesse asc.', s.vam ? fmtInt(s.vam) + ' m/h' : '–', 'en montée'],
            ['Alt. max', s.maxAlt !== null ? fmtInt(s.maxAlt) + ' m' : '–'],
            ['Alt. min', s.minAlt !== null ? fmtInt(s.minAlt) + ' m' : '–']
        ];
        if (e.hr) rows.push(['FC moyenne', e.hr.avg + ' bpm'], ['FC max', e.hr.max + ' bpm']);
        rows.forEach(([l, v, note]) => {
            const c = el('div', 'sd-stat');
            c.append(el('strong', '', v), el('span', '', l));
            if (note) c.append(el('small', '', note));
            grid.appendChild(c);
        });

        // Profil
        const prof = el('div', 'sd-profile');
        const canvas = el('canvas');
        prof.appendChild(canvas);

        // Notes : fusion, diagnostic GPS, correction IGN
        const notes = el('div', 'sd-notes');
        if (e.mergedFrom) notes.appendChild(el('p', '', `Fusionnée avec l'enregistrement du téléphone (${fmtDist(e.mergedFrom.dist)}, +${fmtInt(e.mergedFrom.gain)} m) : la trace de la montre est gardée.`));
        if (e.eleSource === 'ign' && e.gpsGain !== undefined) notes.appendChild(el('p', '', `D+ recalculé avec l'altitude IGN (le GPS du téléphone donnait +${fmtInt(e.gpsGain)} m).`));
        if (e.diag) {
            const d = e.diag;
            notes.appendChild(el('p', d.holes ? 'warn' : '', `Suivi GPS : ${fmtInt(d.points)} points` + (d.holes ? `, ${d.holes} coupure(s) (${d.holesMin} min, la plus longue ${d.maxGapMin} min).` : ', aucune coupure.')));
        }

        // Actions
        const actions = el('div', 'sd-actions');
        const action = (ico, label, fn, cls = '') => {
            const b = el('button', 'sd-action ' + cls);
            b.innerHTML = icon(ico);
            b.append(el('span', '', label));
            b.addEventListener('click', fn);
            actions.appendChild(b);
        };
        action('map', 'Carte', () => {
            closePanel('sortie-detail');
            displayTrack(buildTrack(e.name, e.points.map((p) => ({ lat: p.lat, lng: p.lng, ele: p.alt, gap: !!p.gap }))));
        });
        action('download', 'GPX', () => saveGpx(e));
        action('share', 'Partager', () => shareGpx(e));
        if (e.device !== 'watch' && e.eleSource !== 'ign') action('upload', 'D+ IGN', () => correctElevation(id, { manual: true }));
        action('trash', 'Supprimer', async () => {
            if (!confirm(`Supprimer « ${e.name} » ?`)) return;
            await safe(() => db.historyDel(id));
            closePanel('sortie-detail');
            render();
        }, 'danger');

        card.append(map, titleRow, sub, acts, grid, prof, notes, actions);
        openPanel('sortie-detail');
        drawProfile(canvas, e);
    }

    function drawProfile(canvas, e) {
        if (detailChart) { detailChart.destroy(); detailChart = null; }
        const pts = e.points;
        if (!pts.some((p) => Number.isFinite(p.alt))) { canvas.parentElement.hidden = true; return; }
        const step = Math.max(1, Math.ceil(pts.length / 400));
        const data = [];
        let d = 0;
        for (let i = 0; i < pts.length; i++) {
            if (i && !pts[i].gap) d += haversine(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
            if (i % step === 0 && Number.isFinite(pts[i].alt)) data.push({ x: d / 1000, y: Math.round(pts[i].alt) });
        }
        const color = ACTIVITIES[actOf(e)].color;
        detailChart = new Chart(canvas.getContext('2d'), {
            type: 'line',
            data: { datasets: [{ data, borderColor: color, backgroundColor: color + '22', fill: true, borderWidth: 2, pointRadius: 0, tension: 0.2 }] },
            options: {
                responsive: true, maintainAspectRatio: false, animation: false, locale: 'fr-FR',
                plugins: { legend: { display: false }, tooltip: { callbacks: { title: (c) => c[0].parsed.x.toFixed(1).replace('.', ',') + ' km', label: (c) => c.parsed.y + ' m' } } },
                interaction: { mode: 'nearest', axis: 'x', intersect: false },
                scales: {
                    x: { type: 'linear', grid: { display: false }, ticks: { font: { size: 10 }, color: cssVar('--muted'), callback: (v) => v + ' km' } },
                    y: { grid: { color: cssVar('--border') }, border: { display: false }, ticks: { font: { size: 10 }, color: cssVar('--muted'), maxTicksLimit: 4 } }
                }
            }
        });
    }

    /* =====================================================================
       BRANCHEMENTS
       ===================================================================== */
    $('sp-import-btn').innerHTML = icon('upload') + '<span>Importer</span>';
    $('sp-import-btn').addEventListener('click', () => $('sp-file').click());
    $('sp-file').addEventListener('change', async (ev) => {
        const files = Array.from(ev.target.files || []);
        ev.target.value = '';
        if (files.length) await importFiles(files);
    });
    document.querySelectorAll('#sp-period button').forEach((b) => b.addEventListener('click', () => {
        period = b.dataset.p; store.set('sortiesPeriod', period); render();
    }));
    document.querySelectorAll('#sp-metric button').forEach((b) => b.addEventListener('click', () => { metric = b.dataset.m; render(); }));
    document.addEventListener('mr:page', (ev) => { if (ev.detail === 'sorties') render(); });
    document.addEventListener('mr:theme', () => { if (document.body.dataset.page === 'sorties') render(); if (detailId && !$('sortie-detail').hidden) openDetail(detailId); });

    // Les sorties téléphone anciennes (avant la V2.1) n'ont pas d'activité ni d'appareil : valeurs par défaut
    render();

    window.Sorties = { render, openDetail, importFiles, afterRecording, correctElevation, parseFit, entryFromFit, entryFromGpx, overlaps };
})();
