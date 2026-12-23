/* Vérifie MyRando dans un vrai moteur de navigateur, en imitant les applis Android et iPhone.
   MOTEUR=webkit : le moteur de Safari, le plus proche d'un iPhone (utilisé sur GitHub).
   MOTEUR=chromium : celui d'Android (par défaut).
   Le réseau, le GPS et les fichiers du téléphone sont simulés : ça ne remplace pas un essai sur un vrai téléphone. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import * as playwright from 'playwright';

const RACINE = new URL('../rando-app/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const TUILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const MOTEUR = process.env.MOTEUR || 'chromium';
/* Le moteur de Safari ne sert qu'à l'appli iPhone. En navigation privée (celle des tests), il vide la Cache API
   à chaque rechargement : les modes web et android, qui l'utilisent, y échoueraient à tort. */
const PLATEFORMES = MOTEUR === 'webkit' ? ['ios'] : ['web', 'android', 'ios'];

let serveur, adresse, navigateur;

before(async () => {
    serveur = createServer(async (req, res) => {
        const chemin = new URL(req.url, 'http://x').pathname;
        try {
            const contenu = await readFile(join(RACINE, chemin === '/' ? 'index.html' : chemin));
            res.writeHead(200, { 'Content-Type': TYPES[extname(chemin)] || 'text/html' }).end(contenu);
        } catch { res.writeHead(404).end(); }
    });
    await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
    adresse = `http://127.0.0.1:${serveur.address().port}/index.html`;
    navigateur = await playwright[MOTEUR].launch({ executablePath: process.env.NAVIGATEUR || undefined });
});
after(async () => { await navigateur?.close(); serveur?.close(); });

/* Imite la partie native de l'appli. L'état est gardé dans localStorage : comme sur un téléphone,
   le GPS natif et son journal survivent à un rechargement de la page. */
function fauxTelephone(plateforme) {
    if (plateforme === 'ios') delete window.caches;           // le code iPhone ne doit pas en dépendre
    const lire = () => JSON.parse(localStorage.getItem('__natif') || '{"journal":[],"dernierId":0,"actif":false,"fichiers":{},"appels":[]}');
    const modifier = (fn) => { const n = lire(); const r = fn(n); localStorage.setItem('__natif', JSON.stringify(n)); return r; };
    let ecouteur = null;
    window.__natif = {
        lire,
        refuse: false,
        position(p) {
            modifier((n) => { n.dernierId++; n.journal.push({ ...p, id: n.dernierId }); });
            if (ecouteur) ecouteur(p);
        }
    };
    window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => plateforme,
        Plugins: {
            BackgroundGeolocation: {
                async start(options, cb) {
                    if (window.__natif.refuse) { setTimeout(() => cb(undefined, { code: 'NOT_AUTHORIZED', message: 'Permission denied.' })); return 'id'; }
                    const dejaActif = modifier((n) => { n.appels.push('start'); const d = n.actif; n.actif = true; return d; });
                    if (dejaActif) setTimeout(() => cb(undefined, { code: 'ALREADY_STARTED', message: 'Location tracking already started' }));
                    else ecouteur = cb;
                    return 'id';
                },
                async stop() { ecouteur = null; modifier((n) => { n.appels.push('stop'); n.actif = false; }); },
                async getLocationLog({ afterId = 0, limit = 1000 }) { return { entries: lire().journal.filter((e) => e.id > afterId).slice(0, limit) }; },
                async clearLocationLog({ upToId = Infinity } = {}) { modifier((n) => { n.journal = n.journal.filter((e) => e.id > upToId); }); },
                async openSettings() {}
            },
            Filesystem: {
                async writeFile({ path, data, directory }) { modifier((n) => { n.fichiers[directory + ':' + path] = data; }); return { uri: 'file:///' + path }; }
            },
            Share: { async share() {} }
        }
    };
}

async function ouvrir(plateforme) {
    const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
    const etat = { reseau: true, dialogues: [], erreurs: [], accepter: true };
    // Seulement le vrai réseau : dans le moteur de Safari, les images en mémoire (blob:) passent aussi par ici
    await contexte.route((url) => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', (route) => {
        if (!etat.reseau) return route.abort();
        const url = route.request().url();
        const entetes = { 'Access-Control-Allow-Origin': '*' };
        if (route.request().resourceType() === 'image' || /wmts|opentopomap/.test(url)) return route.fulfill({ body: TUILE, contentType: 'image/png', headers: entetes });
        return route.fulfill({ json: { elevation: [1234], elements: [], features: [] }, headers: entetes });
    });
    if (plateforme !== 'web') await contexte.addInitScript(fauxTelephone, plateforme);
    const page = await contexte.newPage();
    page.on('pageerror', (e) => etat.erreurs.push(String(e)));
    page.on('dialog', (d) => { etat.dialogues.push(d.message()); return etat.accepter ? d.accept() : d.dismiss(); });
    await page.goto(adresse);
    await page.waitForFunction(() => document.getElementById('app-version').textContent.startsWith('Version'));
    return { page, etat, fermer: () => contexte.close() };
}

/* Une marche vers le nord : un point tous les ~11 m et toutes les 5 s */
const marcher = (page, nb, depuis = 0) => page.evaluate(([nb, depuis]) => {
    const debut = Date.now();
    for (let i = 0; i < nb; i++) {
        window.__natif.position({ latitude: 44.85 + (depuis + i) * 0.0001, longitude: 6.35, accuracy: 5, altitude: 1500, speed: 1, bearing: 0, time: debut + i * 5 });
    }
}, [nb, depuis]);

for (const plateforme of PLATEFORMES) {
    test(`${plateforme} : l'appli démarre sans erreur`, async () => {
        const { page, etat, fermer } = await ouvrir(plateforme);
        await page.waitForSelector('.leaflet-tile-loaded');
        assert.deepEqual(etat.erreurs, []);
        await fermer();
    });

    test(`${plateforme} : météo et sentiers restent lisibles sans réseau`, async () => {
        const { page, etat, fermer } = await ouvrir(plateforme);
        const demander = (type, url) => page.evaluate(async ([type, url]) => {
            const r = await Offline.fetchData(type, url);
            await new Promise((ok) => setTimeout(ok, 100));    // l'enregistrement se fait en arrière-plan
            return { ok: r.ok, statut: r.status, hors: r.headers.get('x-rando-cache'), date: Number(r.headers.get('x-rando-fetched')), corps: await r.text() };
        }, [type, url]);
        const cas = [['weather', 'https://api.open-meteo.com/v1/forecast?latitude=44.850,44.9'], ['data', 'https://data.geopf.fr/wfs/ows?cql_filter=INTERSECTS(a,(1 2))']];
        for (const [type, url] of cas) {
            const enLigne = await demander(type, url);
            assert.equal(enLigne.hors, null);
            etat.reseau = false;
            const horsLigne = await demander(type, url);
            assert.equal(horsLigne.hors, '1');
            assert.equal(horsLigne.corps, enLigne.corps);
            assert.equal(horsLigne.date, enLigne.date);
            assert.equal((await demander(type, url + '&jamais=vu')).statut, 504);
            etat.reseau = true;
        }
        await fermer();
    });

    test(`${plateforme} : une carte téléchargée s'affiche sans réseau, puis se supprime`, async () => {
        const { page, etat, fermer } = await ouvrir(plateforme);
        const r = await page.evaluate(async () => {
            const cles = [1, 2, 3].map((x) => tileKey('Plan IGN', { x, y: 5, z: 15 }));
            for (const c of cles) { await tileStore.putSaved(c, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })); await new Promise((ok) => setTimeout(ok, 5)); }
            const cache = await tileStore.saved();
            const reponse = await tileStore.match(cles[1]);
            const type = reponse.headers.get('content-type');
            const octets = Array.from(new Uint8Array(await reponse.arrayBuffer()));
            const avant = await cache.keys();
            await Offline.trim(TILE_CACHE, 2);
            const apres = await cache.keys();
            await Offline.drop(TILE_CACHE); tileStore.reset();
            return { cles, avant, apres, octets, type, reste: await (await tileStore.saved()).keys() };
        });
        assert.deepEqual(r.avant, r.cles);
        assert.deepEqual(r.apres, r.cles.slice(1), 'la plus ancienne est supprimée');
        assert.deepEqual(r.octets, [1, 2, 3]);
        assert.equal(r.type, 'image/png');
        assert.deepEqual(r.reste, []);

        // Zone affichée, puis réseau coupé et appli relancée : la carte est toujours là
        await page.waitForSelector('.leaflet-tile-loaded');
        await page.waitForTimeout(500);
        etat.reseau = false;
        await page.reload();
        await page.waitForSelector('.leaflet-tile-loaded');
        assert.deepEqual(etat.erreurs, []);
        await fermer();
    });
}

for (const plateforme of PLATEFORMES.filter((p) => p !== 'web')) {
    test(`${plateforme} : une sortie s'enregistre depuis le journal GPS natif`, async () => {
        const { page, etat, fermer } = await ouvrir(plateforme);
        await page.click('#record-btn');
        await page.waitForFunction(() => rec.active && window.__natif.lire().actif);
        await marcher(page, 30);
        await page.waitForTimeout(1800);                       // conseil affiché 1,5 s après le départ
        await page.click('#record-btn');
        await page.waitForFunction(async () => !rec.active && (await db.historyAll()).length === 1);
        await page.waitForTimeout(200);
        const { sortie, fichiers } = await page.evaluate(async () => ({ sortie: (await db.historyAll())[0], fichiers: window.__natif.lire().fichiers }));
        assert.equal(sortie.points.length, 30);
        assert.equal(sortie.source, plateforme);
        const conseils = etat.dialogues.join('\n');
        if (plateforme === 'ios') {
            assert.match(conseils, /Position exacte/);
            assert.doesNotMatch(conseils, /Batterie/);
            const [nom] = Object.keys(fichiers);
            assert.match(nom, /^DOCUMENTS:randonnee_.*\.gpx$/, 'copie GPX automatique, à la racine du dossier MyRando');
            assert.equal(fichiers[nom].match(/<trkpt/g).length, 30);
        } else {
            assert.match(conseils, /Batterie/);
            assert.deepEqual(fichiers, {});
            await page.evaluate(async () => saveGpx((await db.historyAll())[0]));
            assert.match(Object.keys(await page.evaluate(() => window.__natif.lire().fichiers))[0], /^DOCUMENTS:MyRando\/randonnee_/);
        }
        assert.deepEqual(etat.erreurs, []);
        await fermer();
    });
}

test('ios : la page rechargée par iOS en pleine sortie ne perd aucun point', async () => {
    const { page, etat, fermer } = await ouvrir('ios');
    await page.click('#record-btn');
    await page.waitForFunction(() => rec.active && window.__natif.lire().actif);
    await marcher(page, 12);
    await page.waitForFunction(() => rec.points.length === 12);
    await page.evaluate(() => persistRecording());
    await page.waitForTimeout(200);
    await marcher(page, 10, 12);                               // écran éteint : seul le journal natif les a
    await page.reload();
    await page.waitForFunction(() => rec.active && rec.paused);
    assert.match(etat.dialogues.at(-1), /Cancel = la sauvegarder/);
    assert.equal(await page.evaluate(() => rec.points.length), 22);

    await page.click('#pause-btn');                            // « Reprendre » : le GPS natif tournait encore
    await page.waitForFunction(() => window.__natif.lire().appels.join() === 'start,start,stop,start');
    await marcher(page, 5, 22);
    await page.waitForFunction(() => rec.points.length === 27);
    assert.deepEqual(etat.erreurs, []);
    await fermer();
});

test('ios : localisation refusée, le message indique où aller', async () => {
    const { page, fermer } = await ouvrir('ios');
    await page.evaluate(() => { window.__natif.refuse = true; });
    await page.click('#gps-btn');
    await page.waitForFunction(() => /Service de localisation > MyRando/.test(document.getElementById('toast').textContent));
    await fermer();
});

test('ios : la base se rouvre quand iOS a coupé la connexion', async () => {
    const { page, fermer } = await ouvrir('ios');
    const lu = await page.evaluate(async () => {
        await db.set('essai', 1);
        const normale = IDBDatabase.prototype.transaction;
        let coupures = 0;
        IDBDatabase.prototype.transaction = function (...a) {
            if (!coupures++) throw new DOMException('Connection to Indexed Database server lost.', 'UnknownError');
            return normale.apply(this, a);
        };
        await db.set('essai', 2);
        return db.get('essai');
    });
    assert.equal(lu, 2);
    await fermer();
});

test("android : les données de la version 2.5.1 sont retrouvées après la mise à jour", { skip: !PLATEFORMES.includes('android') }, async () => {
    const { page, etat, fermer } = await ouvrir('android');
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=45';
    await page.evaluate(async (url) => {
        const c = await caches.open('rando-weather-v1');
        await c.put(new Request(url, { headers: { Accept: 'application/json' } }), new Response('{"ancien":true}', { headers: { Vary: 'Accept', 'x-rando-fetched': '1000' } }));
    }, url);
    etat.reseau = false;
    const r = await page.evaluate(async (url) => { const r = await Offline.fetchData('weather', url); return [r.headers.get('x-rando-fetched'), await r.text()]; }, url);
    assert.deepEqual(r, ['1000', '{"ancien":true}']);
    await fermer();
});
