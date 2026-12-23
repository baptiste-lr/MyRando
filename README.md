# MyRando

Appli de randonnée pour **Android** et **iPhone** : carte, position GPS, traces GPX, enregistrement des sorties écran éteint, cartes hors-ligne, météo et vue 3D.

Le même code sert aux deux téléphones. Version actuelle : **2.6.0**. Les fichiers à installer sont dans [Releases](../../releases/latest).

<!-- captures de l'appli : docs/images/appli-*.png -->

## Ce que fait MyRando

- **Se repérer :** position, boussole et navigation sur une trace GPX, avec la distance et le dénivelé restants.
- **Enregistrer sa sortie**, même écran éteint, puis revoir ses statistiques, l'exporter ou la partager.
- **Partir sans réseau :** cartes OpenTopoMap et IGN à télécharger avant le départ.
- **Préparer :** météo, bulletin avalanche, sentiers IGN, itinéraires Camptocamp et Visorando.
- **Voir le relief** en 3D.

Pas de compte à créer : tes sorties restent sur ton téléphone.

## Installer l'appli

| Ton téléphone | Ce qu'il te faut | Durée de l'installation | Guide |
|---|---|---|---|
| **Android** | Juste le téléphone | Illimitée | [Installer sur Android](docs/installer-android.md) |
| **iPhone, avec un Mac** | Un Mac et un compte Apple gratuit | 7 jours, puis on réinstalle | [Installer sur iPhone, méthode Mac](docs/installer-iphone.md#méthode-1--avec-un-mac) |
| **iPhone, sans Mac** | Un PC Windows et un compte Apple gratuit | 7 jours, puis on réinstalle | [Installer sur iPhone, méthode Windows](docs/installer-iphone.md#méthode-2--avec-un-pc-windows) |

> **iPhone : à savoir avant de partir en rando.** Avec un compte Apple gratuit, l'appli ne s'ouvre plus au bout de 7 jours. C'est une règle d'Apple. Réinstalle-la la veille d'une sortie : tes données sont gardées si tu ne supprimes pas l'appli.

## Où en est la version iPhone

Le code est adapté et testé automatiquement, mais **il n'a pas encore tourné sur un vrai iPhone**. Le GPS écran éteint en montagne ne peut se vérifier que sur le terrain. Avant de compter dessus, suis la [liste d'essais sur iPhone](docs/tester-iphone.md).

| Fonction | Android | iPhone |
|---|---|---|
| Enregistrement écran éteint | Oui | Prévu, à vérifier sur un vrai iPhone |
| Cartes, météo et sentiers hors-ligne | Oui | Oui, avec un stockage adapté à l'iPhone |
| Où sont les GPX | `Documents/MyRando` | Appli Fichiers > Sur mon iPhone > MyRando |
| Copie GPX automatique en fin de sortie | Non, bouton « GPX » | Oui, récupérable même si l'appli a expiré |

## Ce que contient le projet

| Dossier | Contenu |
|---|---|
| `rando-app/` | **L'appli.** C'est ici qu'on modifie le code |
| `android/` | Le projet Android, à ouvrir avec Android Studio |
| `ios/` | Le projet iPhone, à ouvrir avec Xcode |
| `outils/` | Le script qui copie `rando-app/` dans les deux projets |
| `tests/` | Les vérifications automatiques |
| `docs/` | Les guides |

## Tous les guides

- [Installer sur iPhone](docs/installer-iphone.md)
- [Installer sur Android](docs/installer-android.md)
- [Tester MyRando sur iPhone](docs/tester-iphone.md)
- [Comprendre et modifier le projet](docs/comprendre-le-projet.md)
- [Fabriquer l'APK Android](docs/fabriquer-apk.md)
- [Mettre le projet sur GitHub](docs/publier-sur-github.md)
