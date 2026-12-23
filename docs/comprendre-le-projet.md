# Comprendre et modifier le projet

## Le principe

MyRando est une appli web (HTML, CSS, JavaScript) emballée dans une vraie appli de téléphone par [Capacitor](https://capacitorjs.com). On écrit le code une fois, dans `rando-app/`, et il sert aux deux téléphones.

```
rando-app/  ──►  npm run android  ──►  android/  ──►  Android Studio  ──►  APK
            ──►  npm run ios      ──►  ios/      ──►  Xcode           ──►  iPhone
```

Capacitor ajoute ce qu'une page web ne sait pas faire :

| Module | Rôle |
|---|---|
| `@capgo/background-geolocation` | GPS écran éteint. Il écrit chaque position dans un journal, relu par l'appli au réveil |
| `@capacitor/filesystem` | Enregistrer les GPX dans les fichiers du téléphone |
| `@capacitor/share` | Partager un GPX |

## Les fichiers de l'appli

| Fichier | Rôle |
|---|---|
| `offline.js` | Reconnaît la plateforme et garde les données pour le hors-ligne |
| `app.js` | Carte, GPS, enregistrement, GPX, cartes à télécharger |
| `sorties.js` | Historique et statistiques des sorties |
| `explore.js` | Sentiers et pistes de l'IGN |
| `weather.js`, `bera.js` | Météo et bulletin avalanche |
| `itineraires.js`, `poi.js` | Camptocamp, Visorando, sommets et refuges |
| `view3d.js` | Vue 3D |
| `sw.js` | Version navigateur seulement : ouvre l'appli sans réseau |

## Ce qui change sur iPhone

| Sujet | Pourquoi | Solution |
|---|---|---|
| Hors-ligne | Les applis iPhone de ce type n'ont pas de service worker | `offline.js` enregistre tout dans une base IndexedDB. Android garde son stockage d'origine |
| GPS écran éteint | Apple exige une déclaration | `NSLocation…UsageDescription` et `UIBackgroundModes` dans `ios/App/App/Info.plist` |
| Page rechargée par iOS en pleine sortie | iOS libère de la mémoire quand il en manque | L'appli relit le journal GPS et relance le module |
| Connexion à la base coupée en arrière-plan | iOS peut la fermer | `openIdb` la rouvre et recommence |
| GPX dans l'appli Fichiers | Dossier caché par défaut | `UIFileSharingEnabled` et `LSSupportsOpeningDocumentsInPlace` |
| Appli qui expire au bout de 7 jours | Règle d'Apple | Copie GPX automatique à la fin de chaque sortie |

Dans le code, `IS_IOS` et `PLATFORM` (`'web'`, `'android'` ou `'ios'`) servent à distinguer les cas.

## Modifier et essayer sur le PC

1. Ouvre `rando-app/` dans VS Code et lance **Go Live**.
2. Après une modification, recharge avec **Ctrl + Maj + R**.

Le GPS écran éteint, les fichiers et le partage ne marchent que dans l'appli installée.

## Sortir une nouvelle version

1. Dans `rando-app/app.js`, monte `APP_VERSION`, par exemple `2.6.1`.
2. Dans `rando-app/sw.js`, monte le numéro de `APP_CACHE`, sinon le navigateur peut garder l'ancienne version.
3. Envoie les modifications sur GitHub et attends la coche verte dans l'onglet **Actions**.
4. [Fabrique l'APK](fabriquer-apk.md). Pour l'iPhone, télécharge **MyRando-iPhone** dans les **Artifacts** de l'exécution : c'est le `.ipa`.
5. Mets les deux fichiers dans une nouvelle **Release**. Le numéro de version des deux applis se règle tout seul.

## Les vérifications automatiques

À chaque envoi, GitHub teste l'appli avec les moteurs d'Android et de Safari, compile les deux applis et ouvre MyRando dans un iPhone simulé. Les captures sont dans les **Artifacts** de l'exécution.

Pour lancer les tests sur ton ordinateur :

```
npm install
npx playwright install chromium webkit
npm run verifier
```

Le GPS y est simulé : ça ne remplace pas la [liste d'essais](tester-iphone.md) sur un vrai téléphone.

## Attention

- Ce dépôt est **public** : n'y mets jamais de mot de passe ni de clé personnelle, par exemple ta clé Météo-France. Elle se saisit dans l'appli et reste sur le téléphone.
- La clé SCAN 25 du code est la clé provisoire publiée par l'IGN, pas une clé personnelle.
