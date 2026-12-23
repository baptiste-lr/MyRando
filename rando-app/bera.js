/* =====================================================================
   BULLETIN D'ESTIMATION DU RISQUE D'AVALANCHE (BERA / BRA) dans « Météo & neige »
   Source : API « DonneesPubliquesBRA » du portail Météo-France (clé gratuite à créer,
   à coller dans Menu > Paramètres). 36 massifs, bulletin quotidien vers 16 h,
   de début novembre à fin mai.
   Massif : trouvé automatiquement (contours des massifs fournis par l'API) à partir du
   sommet de la trace, de ta position ou du centre de la carte ; modifiable à la main.
   ===================================================================== */
(function () {
    'use strict';

    const API = 'https://public-api.meteofrance.fr/public/DPBRA/v1';
    const SITE = 'https://meteofrance.com/meteo-montagne';
    const CACHE_MS = 2 * 3600 * 1000;          // un bulletin est rechargé au plus toutes les 2 h
    const MASSIFS_TTL = 30 * 24 * 3600 * 1000;  // contours des massifs : 30 jours

    // Identifiants officiels (annexe du descriptif technique Météo-France)
    const MASSIFS = {
        1: 'Chablais', 2: 'Aravis', 3: 'Mont-Blanc', 4: 'Bauges', 5: 'Beaufortain', 6: 'Haute-Tarentaise', 7: 'Chartreuse',
        8: 'Belledonne', 9: 'Maurienne', 10: 'Vanoise', 11: 'Haute-Maurienne', 12: 'Grandes-Rousses', 13: 'Thabor', 14: 'Vercors',
        15: 'Oisans', 16: 'Pelvoux', 17: 'Queyras', 18: 'Dévoluy', 19: 'Champsaur', 20: 'Embrunais-Parpaillon', 21: 'Ubaye',
        22: 'Haut-Var Haut-Verdon', 23: 'Mercantour', 40: 'Cinto-Rotondo', 41: 'Renoso-Incudine', 64: 'Pays-Basque',
        65: 'Aspe-Ossau', 66: 'Haute-Bigorre', 67: 'Aure-Louron', 68: 'Luchonnais', 69: 'Couserans', 70: 'Haute-Ariège',
        71: 'Andorre', 72: 'Orlu-St-Barthélemy', 73: 'Capcir-Puymorens', 74: 'Cerdagne-Canigou'
    };
    const LEVELS = {
        1: ['Faible', '#c4e17f', '#1f2328'], 2: ['Limité', '#ffe066', '#1f2328'], 3: ['Marqué', '#ff922b', '#fff'],
        4: ['Fort', '#e03131', '#fff'], 5: ['Très fort', '#5c0a0a', '#fff']
    };
    const ORIENTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const ORIENT_FR = { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' };

    const box = $('bera-box');
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const getKey = () => (store.get('mfApiKey', '') || '').trim();

    /* ---------- Validité de la clé : 3 ans maximum chez Météo-France ---------- */
    const KEY_VALIDITY_MS = 94672800 * 1000;      // durée choisie à la création de la clé (3 ans)
    const KEY_WARN_DAYS = 30;                      // prévenir un mois avant
    const DAY = 86400000;

    /* La clé « API Key » est un jeton JWT : sa date de fin y est souvent inscrite (champ exp).
       Sinon : date d'enregistrement dans MyRando + 3 ans. */
    function jwtExpiry(key) {
        const parts = key.split('.');
        if (parts.length !== 3) return null;
        try {
            const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            const json = JSON.parse(atob(b64 + '==='.slice((b64.length + 3) % 4)));
            return Number.isFinite(json.exp) && json.exp > 0 ? json.exp * 1000 : null;
        } catch { return null; }
    }
    function keyExpiry() {
        const key = getKey();
        if (!key) return null;
        const exp = jwtExpiry(key);
        if (exp) return { at: exp, exact: true };
        let saved = store.get('mfKeyAt', null);
        if (!saved || saved.key !== key.slice(-12)) {      // clé enregistrée avant cette version : on part d'aujourd'hui
            saved = { key: key.slice(-12), at: Date.now() };
            store.set('mfKeyAt', saved);
        }
        return { at: saved.at + KEY_VALIDITY_MS, exact: false };
    }
    const fmtDay = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const daysLeft = (t) => Math.ceil((t - Date.now()) / DAY);

    function expiryText() {
        const e = keyExpiry();
        if (!e) return '';
        const d = daysLeft(e.at);
        if (d <= 0) return `Clé expirée depuis le ${fmtDay(e.at)} : génère-en une nouvelle sur le portail Météo-France.`;
        return `Clé valable jusqu'au ${fmtDay(e.at)}${e.exact ? '' : ' (environ, 3 ans après son enregistrement)'}` +
            (d <= KEY_WARN_DAYS ? ` : plus que ${d} jour${d > 1 ? 's' : ''}, pense à la renouveler.` : '.');
    }
    function refreshExpiry() {
        const p = $('mf-key-expiry');
        if (!p) return;
        p.textContent = expiryText();
        const e = keyExpiry();
        p.classList.toggle('warn', !!e && daysLeft(e.at) <= KEY_WARN_DAYS);
    }
    /* Bandeau d'alerte au-dessus du bulletin, et rappel une fois par jour à l'ouverture */
    function expiryWarning() {
        const e = keyExpiry();
        if (!e || daysLeft(e.at) > KEY_WARN_DAYS) return null;
        const w = el('div', 'bra-expiry');
        w.append(el('span', '', expiryText()));
        const b = el('button', 'btn', 'Paramètres');
        b.addEventListener('click', () => { closePanel('weather-panel'); openPanel('settings-panel'); });
        w.appendChild(b);
        return w;
    }
    function dailyReminder() {
        const e = keyExpiry();
        if (!e || daysLeft(e.at) > KEY_WARN_DAYS) return;
        const today = new Date().toDateString();
        if (store.get('mfKeyWarned', '') === today) return;
        store.set('mfKeyWarned', today);
        const d = daysLeft(e.at);
        setTimeout(() => toast(d <= 0 ? 'Ta clé Météo-France a expiré : le bulletin avalanche ne s\'affiche plus. Renouvelle-la (Menu > Paramètres).'
            : `Ta clé Météo-France expire dans ${d} jour${d > 1 ? 's' : ''} (le ${fmtDay(e.at)}). Renouvelle-la avant ta prochaine sortie (Menu > Paramètres).`, 8000), 2500);
    }

    /* ---------- Réseau (clé dans l'en-tête « apikey ») ---------- */
    async function get(url, type) {
        const headers = { apikey: getKey(), accept: type === 'json' ? 'application/json' : '*/*' };
        try {
            const r = await fetch(url, { headers });
            if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
            return type === 'json' ? r.json() : r.text();
        } catch (e) {
            // Dans l'appli, le module HTTP natif contourne les restrictions du navigateur
            if (NATIVE && NATIVE.CapacitorHttp && !e.status) {
                const r = await NATIVE.CapacitorHttp.get({ url, headers, responseType: type === 'json' ? 'json' : 'text' });
                if (r.status >= 200 && r.status < 300) return type === 'json' && typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
                throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
            }
            throw e;
        }
    }

    /* ---------- Massif à partir d'une position ---------- */
    function inRing(lat, lng, ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [xi, yi] = ring[i], [xj, yj] = ring[j];
            if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
    }
    function inGeometry(lat, lng, g) {
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        return polys.some((p) => inRing(lat, lng, p[0]) && !p.slice(1).some((hole) => inRing(lat, lng, hole)));
    }
    function featureId(f) {
        const p = f.properties || {};
        const v = p.code ?? p.id ?? p.massif ?? p.id_massif ?? p.numero ?? f.id;
        return v === undefined ? null : parseInt(v, 10);
    }

    async function massifsGeo() {
        const cached = store.get('braMassifs', null);
        if (cached && Date.now() - cached.at < MASSIFS_TTL) return cached.geo;
        const geo = await get(API + '/liste-massifs', 'json');
        // On ne garde que les contours (allégés) et l'identifiant
        const slim = { type: 'FeatureCollection', features: (geo.features || []).map((f) => ({ id: featureId(f), geometry: f.geometry })).filter((f) => f.id && f.geometry) };
        store.set('braMassifs', { at: Date.now(), geo: slim });
        return slim;
    }

    async function findMassif(lat, lng) {
        try {
            const geo = await massifsGeo();
            const f = geo.features.find((x) => inGeometry(lat, lng, x.geometry));
            return f ? f.id : null;
        } catch { return null; }
    }

    function where() {
        if (typeof track !== 'undefined' && track && track.pts.length) {
            let m = 0;
            if (track.hasEle) track.pts.forEach((p, i) => { if (p.ele > track.pts[m].ele) m = i; });
            return { lat: track.pts[m].lat, lng: track.pts[m].lng, label: track.hasEle ? 'sommet de la trace' : 'départ de la trace' };
        }
        if (typeof lastFix !== 'undefined' && lastFix) return { lat: lastFix.lat, lng: lastFix.lng, label: 'ta position' };
        const c = map.getCenter();
        return { lat: c.lat, lng: c.lng, label: 'centre de la carte' };
    }

    /* ---------- Lecture du bulletin XML ---------- */
    const attr = (node, name) => (node ? node.getAttribute(name) : null);
    const first = (doc, tag) => doc.getElementsByTagName(tag)[0] || null;
    const textOf = (node) => (node ? node.textContent.replace(/\s+/g, ' ').trim() : '');

    function parseBulletin(xml) {
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) throw new Error('Bulletin illisible');
        const root = doc.documentElement;
        const r = first(doc, 'RISQUE');
        const pente = first(doc, 'PENTE');
        const enn = first(doc, 'ENNEIGEMENT');
        const nf = first(doc, 'NEIGEFRAICHE');
        const n24 = nf ? Array.from(nf.getElementsByTagName('NEIGE24H')) : [];
        const stab = first(doc, 'STABILITE');
        const qual = first(doc, 'QUALITE');
        const j2 = first(doc, 'RisqueJ2');
        const num = (v) => (v === null || v === '' ? null : parseInt(v, 10));
        return {
            massif: attr(root, 'MASSIF'),
            date: attr(root, 'DATEBULLETIN'),
            validity: attr(root, 'DATEVALIDITE') || attr(root, 'DATEECHEANCE'),
            risk1: num(attr(r, 'RISQUE1')), risk2: num(attr(r, 'RISQUE2')), alt: num(attr(r, 'ALTITUDE')),
            loc1: attr(r, 'LOC1'), loc2: attr(r, 'LOC2'),
            evol1: num(attr(r, 'EVOLURISQUE1')), evol2: num(attr(r, 'EVOLURISQUE2')),
            max: num(attr(r, 'RISQUEMAXI')), comment: attr(r, 'COMMENTAIRE') || '',
            slopes: pente ? ORIENTS.filter((o) => attr(pente, o) === 'true') : [],
            summary: textOf(first(doc, 'RESUME')),
            stability: textOf(stab && first(stab, 'TEXTE') ? stab.getElementsByTagName('TEXTE')[0] : stab),
            quality: textOf(qual && qual.getElementsByTagName('TEXTE')[0]),
            snowNorth: num(attr(enn, 'LimiteNord')), snowSouth: num(attr(enn, 'LimiteSud')),
            freshAlt: num(attr(nf, 'ALTITUDESS')),
            fresh: n24.map((n) => ({ date: attr(n, 'DATE'), min: num(attr(n, 'SS24Min')), max: num(attr(n, 'SS24Max')) })),
            j2: j2 ? textOf(j2) || attr(j2, 'RISQUE') : '',
            avis: textOf(first(doc, 'AVIS'))
        };
    }

    async function bulletin(id, force) {
        const key = 'bra:' + id;
        const cached = store.get(key, null);
        if (!force && cached && Date.now() - cached.at < CACHE_MS) return { ...cached.b, fromCache: false, at: cached.at };
        try {
            const xml = await get(`${API}/massif/BRA?id-massif=${id}&format=xml`, 'text');
            const b = parseBulletin(xml);
            store.set(key, { at: Date.now(), b });
            return { ...b, at: Date.now() };
        } catch (e) {
            if (cached) return { ...cached.b, fromCache: true, at: cached.at };   // hors-ligne : dernier bulletin connu
            throw e;
        }
    }

    /* ---------- Affichage ---------- */
    function levelChip(n, big) {
        const lv = LEVELS[n] || ['?', '#dee2e6', '#1f2328'];
        const c = el('span', 'bra-level' + (big ? ' big' : ''), String(n || '?'));
        c.style.background = lv[1];
        c.style.color = lv[2];
        c.title = lv[0];
        return c;
    }

    function rose(slopes) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '-50 -50 100 100');
        svg.setAttribute('class', 'bra-rose');
        ORIENTS.forEach((o, i) => {
            const a0 = (i * 45 - 22.5 - 90) * Math.PI / 180, a1 = (i * 45 + 22.5 - 90) * Math.PI / 180;
            const p = document.createElementNS(ns, 'path');
            p.setAttribute('d', `M0 0 L${40 * Math.cos(a0)} ${40 * Math.sin(a0)} A40 40 0 0 1 ${40 * Math.cos(a1)} ${40 * Math.sin(a1)} Z`);
            p.setAttribute('fill', slopes.includes(o) ? '#e03131' : cssVar('--surface-2'));
            p.setAttribute('stroke', cssVar('--surface'));
            p.setAttribute('stroke-width', '2');
            svg.appendChild(p);
        });
        const t = document.createElementNS(ns, 'text');
        t.setAttribute('x', '0'); t.setAttribute('y', '-42'); t.setAttribute('text-anchor', 'middle');
        t.setAttribute('font-size', '12'); t.setAttribute('font-weight', '700'); t.setAttribute('fill', cssVar('--muted'));
        t.textContent = 'N';
        svg.appendChild(t);
        return svg;
    }

    const fmtDate = (s) => {
        const d = s ? new Date(s) : null;
        return d && !isNaN(d) ? d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
    };

    function renderBulletin(b, id, whereLabel, auto) {
        box.textContent = '';
        const card = el('div', 'weather-card bra-card');
        const head = el('div', 'bra-head');
        const title = el('div');
        title.append(el('h3', '', 'Risque d\'avalanche'));
        title.append(el('div', 'weather-place', `Massif ${MASSIFS[id] || b.massif || id}` + (auto ? ` (${whereLabel})` : '')));
        head.append(title, levelChip(b.max || Math.max(b.risk1 || 0, b.risk2 || 0), true));
        card.appendChild(head);

        // Risque selon l'altitude
        const rows = el('div', 'bra-rows');
        const row = (label, n) => {
            const r = el('div', 'bra-row');
            r.append(levelChip(n), el('span', '', `${label} : ${(LEVELS[n] || ['?'])[0].toLowerCase()}`));
            rows.appendChild(r);
        };
        if (b.risk2 && b.alt) { row(`Au-dessus de ${b.alt} m`, b.risk2); row(`En dessous de ${b.alt} m`, b.risk1); }
        else row(b.alt ? `Toutes altitudes` : 'Risque', b.risk1);
        const mid = el('div', 'bra-mid');
        const roseBox = el('div', 'bra-rose-box');
        roseBox.append(rose(b.slopes), el('small', '', b.slopes.length ? 'Pentes les plus dangereuses : ' + b.slopes.map((o) => ORIENT_FR[o]).join(', ') : 'Pas d\'orientation particulière'));
        mid.append(rows, roseBox);
        card.appendChild(mid);

        if (b.avis) card.appendChild(el('p', 'bra-avis', b.avis));
        const texts = [['En résumé', b.comment || b.summary], ['Stabilité du manteau', b.stability], ['Qualité de la neige', b.quality], ['Tendance', b.j2]];
        texts.filter(([, t]) => t).forEach(([k, t], i) => {
            const d = el('details');
            if (i === 0) d.open = true;
            d.append(el('summary', '', k), el('p', '', t));
            card.appendChild(d);
        });

        const facts = el('ul', 'weather-rows');
        const fact = (l, v) => { if (!v) return; const li = el('li'); li.append(el('span', 'wr-label', l), el('span', 'wr-value', v)); facts.appendChild(li); };
        if (b.snowNorth || b.snowSouth) fact('Limite de l\'enneigement', `nord ${b.snowNorth ?? '–'} m · sud ${b.snowSouth ?? '–'} m`);
        const lastFresh = b.fresh.filter((f) => f.max !== null).slice(-3);
        if (lastFresh.length) fact(`Neige fraîche ${b.freshAlt ? 'à ' + b.freshAlt + ' m' : ''}`, lastFresh.map((f) => `${f.max} cm`).join(' / ') + ' (derniers jours)');
        fact('Bulletin', fmtDate(b.date) + (b.validity ? ' · valable jusqu\'au ' + fmtDate(b.validity) : ''));
        card.appendChild(facts);
        if (b.fromCache) card.appendChild(el('p', 'hint', 'Hors-ligne : dernier bulletin enregistré.'));

        card.appendChild(massifPicker(id));
        const link = el('a', 'bra-link', 'Bulletin complet sur meteofrance.com');
        link.href = SITE; link.target = '_blank'; link.rel = 'noopener noreferrer';
        card.appendChild(link);
        box.appendChild(card);
    }

    function massifPicker(current) {
        const lab = el('label', 'field bra-pick', 'Massif');
        const sel = el('select');
        const auto = el('option', '', 'Automatique (d\'après la trace ou la carte)');
        auto.value = 'auto';
        sel.appendChild(auto);
        Object.keys(MASSIFS).sort((a, b) => MASSIFS[a].localeCompare(MASSIFS[b], 'fr')).forEach((k) => {
            const o = el('option', '', MASSIFS[k]);
            o.value = k;
            sel.appendChild(o);
        });
        sel.value = store.get('braMassif', 'auto') === 'auto' ? 'auto' : String(current);
        sel.addEventListener('change', () => { store.set('braMassif', sel.value); load(); });
        lab.appendChild(sel);
        return lab;
    }

    function message(text, withSettings) {
        box.textContent = '';
        const card = el('div', 'weather-card bra-card');
        card.append(el('h3', '', 'Risque d\'avalanche'), el('p', 'bra-msg', text));
        if (withSettings) {
            const b = el('button', 'btn', 'Ouvrir les paramètres');
            b.addEventListener('click', () => { closePanel('weather-panel'); openPanel('settings-panel'); });
            card.appendChild(b);
        }
        const link = el('a', 'bra-link', 'Bulletin sur meteofrance.com');
        link.href = SITE; link.target = '_blank'; link.rel = 'noopener noreferrer';
        card.appendChild(link);
        box.appendChild(card);
    }

    function inSeason(d = new Date()) {
        const m = d.getMonth() + 1;
        return m >= 11 || m <= 5;      // novembre à fin mai
    }

    async function load(force) {
        if (!box) return;
        if (!getKey()) {
            message('Pour afficher le bulletin avalanche ici, ajoute ta clé gratuite Météo-France dans Menu > Paramètres.', true);
            return;
        }
        const ex = keyExpiry();
        if (ex && daysLeft(ex.at) <= 0) {
            message(`Ta clé Météo-France a expiré le ${fmtDay(ex.at)}. Génère-en une nouvelle sur le portail Météo-France et colle-la dans Menu > Paramètres.`, true);
            return;
        }
        box.textContent = '';
        box.appendChild(el('p', 'hint', 'Bulletin avalanche : chargement…'));
        const choice = store.get('braMassif', 'auto');
        const w = where();
        let id = choice !== 'auto' ? parseInt(choice, 10) : await findMassif(w.lat, w.lng);
        if (!id) {
            message(`Aucun massif couvert par le bulletin au ${w.label}. Choisis un massif :`);
            box.firstChild.insertBefore(massifPicker(null), box.firstChild.lastChild);
            return;
        }
        try {
            const b = await bulletin(id, force);
            renderBulletin(b, id, w.label, choice === 'auto');
            const warn = expiryWarning();
            if (warn) box.prepend(warn);
        } catch (e) {
            console.warn('BERA', e);
            if (e.status === 401 || e.status === 403) message('Météo-France refuse la clé : vérifie-la dans Menu > Paramètres (elle doit être de type « API Key » et abonnée au bulletin avalanche).', true);
            else if (e.status === 404 || !inSeason()) message(`Pas de bulletin disponible pour ${MASSIFS[id] || 'ce massif'} : il est publié de début novembre à fin mai.`);
            else message('Bulletin avalanche indisponible pour le moment (réseau ou service Météo-France).');
        }
    }

    /* ---------- Paramètres : clé Météo-France ---------- */
    const keyInput = $('mf-key');
    keyInput.value = getKey();
    $('mf-key-save').addEventListener('click', async () => {
        const newKey = keyInput.value.trim();
        if (newKey !== getKey()) store.set('mfKeyAt', newKey ? { key: newKey.slice(-12), at: Date.now() } : null);
        store.set('mfApiKey', newKey);
        refreshExpiry();
        const st = $('mf-key-status');
        if (!getKey()) { st.textContent = 'Clé supprimée.'; return; }
        st.textContent = 'Vérification…';
        try {
            await bulletin(8, true);          // Belledonne : simple test d'accès
            st.textContent = 'Clé valide : le bulletin s\'affichera dans « Météo & neige ».';
        } catch (e) {
            st.textContent = e.status === 401 || e.status === 403 ? 'Clé refusée par Météo-France.'
                : e.status === 404 ? 'Clé enregistrée (pas de bulletin en ce moment, hors saison ?).'
                    : 'Clé enregistrée, mais Météo-France ne répond pas (réseau ?).';
        }
    });

    $('weather-btn').addEventListener('click', () => load(false));
    $('weather-refresh').addEventListener('click', () => load(true));
    $('settings-btn').addEventListener('click', () => { closePanel('menu-panel'); refreshExpiry(); openPanel('settings-panel'); });
    refreshExpiry();
    dailyReminder();

    window.Bera = { load, parseBulletin, findMassif, inGeometry, keyExpiry, jwtExpiry };
})();
