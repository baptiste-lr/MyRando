'use strict';

/* =====================================================================
   PLATEFORME ET STOCKAGE HORS-LIGNE (chargé en premier, avant app.js)

   Trois environnements pour le même code : navigateur, appli Android, appli iPhone.
   L'appli iPhone n'a pas de service worker. Tout ce qui doit marcher sans réseau
   (tuiles, relief, météo, sentiers) est donc enregistré ici, par la page elle-même :
   - navigateur et Android : Cache API, avec les mêmes noms de cache que les versions
     précédentes (les cartes déjà téléchargées restent valables) ;
   - iPhone : IndexedDB, une base séparée de celle des sorties.
   ===================================================================== */
const PLATFORM = window.Capacitor && window.Capacitor.isNativePlatform() ? window.Capacitor.getPlatform() : 'web';   // 'web' | 'android' | 'ios'
const IS_IOS = PLATFORM === 'ios';

/* Ouvre une base IndexedDB et renvoie run(magasin, mode, action).
   iOS peut couper la connexion à la base quand l'appli passe en arrière-plan : dans ce cas on la
   rouvre et on recommence une fois. Les actions doivent donc pouvoir être rejouées (put, get, delete). */
function openIdb(name, version, upgrade) {
    let opening = null;
    function open() {
        if (!opening) {
            const p = new Promise((resolve, reject) => {
                const req = indexedDB.open(name, version);
                req.onupgradeneeded = () => upgrade(req.result);
                req.onsuccess = () => {
                    req.result.onclose = () => { if (opening === p) opening = null; };
                    resolve(req.result);
                };
                req.onerror = () => reject(req.error);
            });
            opening = p;
            p.catch(() => { if (opening === p) opening = null; });
        }
        return opening;
    }
    async function attempt(storeName, mode, fn) {
        const d = await open();
        return new Promise((resolve, reject) => {
            const tx = d.transaction(storeName, mode);
            const req = fn(tx.objectStore(storeName));
            tx.oncomplete = () => resolve(req ? req.result : undefined);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    }
    const connectionLost = (e) => !e || e.name === 'InvalidStateError' || e.name === 'UnknownError' || /connection/i.test(e.message || '');
    return async function run(storeName, mode, fn) {
        const used = opening;
        try { return await attempt(storeName, mode, fn); }
        catch (e) {
            if (!connectionLost(e)) throw e;
            if (opening === used) opening = null;      // une autre action l'a peut-être déjà rouverte
            return attempt(storeName, mode, fn);
        }
    };
}

/* Offline.open(nom) : petit cache { match, put, delete, keys }, identique partout.
   Les clés sont des adresses, keys() les renvoie de la plus ancienne à la plus récente. */
const Offline = (() => {
    const useIdb = IS_IOS || !('caches' in window);
    const ok = useIdb ? 'indexedDB' in window : true;

    /* ---------- iPhone : IndexedDB ---------- */
    let runP = null;
    const run = (...args) => (runP || (runP = openIdb('rando-cache', 1, (d) => {
        d.createObjectStore('entries', { keyPath: ['cache', 'url'] }).createIndex('age', ['cache', 'at']);
    })))(...args);
    const wholeCache = (name) => IDBKeyRange.bound([name, 0], [name, Infinity]);
    const absolute = (url) => new URL(url, location.href).href;

    function idbCache(name) {
        return {
            async match(url) {
                const hit = await run('entries', 'readonly', (s) => s.get([name, absolute(url)]));
                return hit ? new Response(hit.body, { headers: hit.headers }) : undefined;
            },
            // Octets bruts plutôt que Blob : plus fiable dans la base de Safari
            async put(url, response) {
                const entry = { cache: name, url: absolute(url), at: Date.now(), headers: Array.from(response.headers), body: await response.arrayBuffer() };
                await run('entries', 'readwrite', (s) => s.put(entry));
            },
            async delete(url) { await run('entries', 'readwrite', (s) => s.delete([name, absolute(url)])); },
            async keys() {
                const keys = await run('entries', 'readonly', (s) => s.index('age').getAllKeys(wholeCache(name)));
                return keys.map((k) => k[1]);
            }
        };
    }
    function idbDrop(name) {
        return run('entries', 'readwrite', (s) => {
            const cursor = s.index('age').openKeyCursor(wholeCache(name));
            cursor.onsuccess = () => {
                const c = cursor.result;
                if (c) { s.delete(c.primaryKey); c.continue(); }
            };
        });
    }

    /* ---------- Navigateur et Android : Cache API ---------- */
    // ignoreVary : les réponses enregistrées par l'ancien service worker doivent être retrouvées
    const opts = { ignoreVary: true };
    async function webCache(name) {
        const c = await caches.open(name);
        return {
            match: (url) => c.match(url, opts),
            put: (url, response) => c.put(url, response),
            delete: (url) => c.delete(url, opts),
            keys: async () => (await c.keys()).map((r) => r.url)
        };
    }

    const open = async (name) => (useIdb ? idbCache(name) : webCache(name));
    const drop = (name) => (useIdb ? idbDrop(name) : caches.delete(name));

    async function trim(name, max) {
        const c = await open(name);
        const keys = await c.keys();
        for (const url of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(url);
    }

    /* ---------- Données : réseau d'abord, dernière réponse connue sinon ----------
       Deux en-têtes sont ajoutés à la réponse :
       - x-rando-fetched : date d'enregistrement (ms)
       - x-rando-cache   : « 1 » quand la réponse vient du stockage du téléphone */
    const KINDS = {
        data: { cache: 'rando-data-v1', max: 150 },         // sentiers et pistes (WFS BD TOPO)
        weather: { cache: 'rando-weather-v1', max: 30 }     // prévisions et altitudes Open-Meteo
    };
    const puts = {};

    async function download(url) {
        try { return await fetch(url); }
        catch (e) {
            // Refusé par le navigateur intégré (CORS) : le module réseau de l'appli n'a pas cette limite
            const http = PLATFORM !== 'web' && navigator.onLine !== false && window.Capacitor.Plugins.CapacitorHttp;
            if (!http) throw e;
            const r = await http.get({ url, responseType: 'text' });
            return new Response(typeof r.data === 'string' ? r.data : JSON.stringify(r.data), { status: r.status });
        }
    }

    async function remember(kind, url, text, headers) {
        const { cache, max } = KINDS[kind];
        try {
            await (await open(cache)).put(url, new Response(text, { headers }));
            puts[kind] = (puts[kind] || 0) + 1;
            if (puts[kind] % 10 === 0) await trim(cache, max);
        } catch (e) { console.warn('Stockage hors-ligne', e); }      // plus de place : la réponse reste utilisable
    }

    async function recall(kind, url) {
        try {
            const hit = await (await open(KINDS[kind].cache)).match(url);
            if (!hit) return null;
            const headers = new Headers(hit.headers);
            headers.set('x-rando-cache', '1');
            return new Response(await hit.text(), { headers });
        } catch { return null; }
    }

    async function fetchData(kind, url) {
        let res = null;
        try {
            res = await download(url);
            if (res.ok) {
                const text = await res.text();
                const headers = { 'Content-Type': 'application/json', 'x-rando-fetched': String(Date.now()) };
                remember(kind, url, text, headers);
                return new Response(text, { headers });
            }
        } catch { /* hors-ligne, ou coupure pendant la réponse */ }
        // Pas de réseau ou serveur en panne : on préfère la dernière réponse connue
        const saved = await recall(kind, url);
        if (saved) return saved;
        return res && !res.ok ? res : new Response('', { status: 504, statusText: 'Hors-ligne' });
    }

    return { ok, open, drop, trim, fetchData };
})();
