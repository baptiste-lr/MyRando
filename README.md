# MyRando

**[▶ Essayer MyRando tout de suite, sans rien installer](https://baptiste-lr.github.io/MyRando/rando-app/)**

Ce lien ouvre l'appli dans ton navigateur, sur téléphone ou sur ordinateur, pour te faire une idée. [L'appli installée](#installer-lappli) fait plus de choses : enregistrement écran éteint et itinéraires Camptocamp, par exemple.

Appli de randonnée pour **Android** et **iPhone** : carte, position GPS, traces GPX, enregistrement des sorties écran éteint, cartes hors-ligne, météo et vue 3D. Version actuelle : **2.6.0**.

<table>
<tr>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-carte.jpg" alt="Trace GPX sur la carte, avec le profil et le dénivelé restant" width="200"><br><b>Suivre une trace</b></td>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-3d.jpg" alt="Trace en 3D avec les sommets, cols et refuges" width="200"><br><b>Voir le relief en 3D</b></td>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-explorer.jpg" alt="Sentiers et itinéraires balisés autour de soi" width="200"><br><b>Explorer les sentiers</b></td>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-itineraires.jpg" alt="Itinéraires de ski de rando Camptocamp sur la carte" width="200"><br><b>Trouver un itinéraire</b></td>
</tr>
<tr>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-meteo.jpg" alt="Météo heure par heure au départ de la trace" width="200"><br><b>Consulter la météo</b></td>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-avalanche.jpg" alt="Risque avalanche du massif de la trace" width="200"><br><b>Lire le bulletin avalanche</b></td>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-hors-ligne.jpg" alt="Choix de la zone et des cartes à télécharger" width="200"><br><b>Télécharger les cartes</b></td>
<td width="25%" valign="top" align="center"><img src="docs/images/appli-sorties.jpg" alt="Statistiques des sorties du mois" width="200"><br><b>Suivre ses sorties</b></td>
</tr>
</table>

*Captures faites sur un téléphone Android. Les données météo et avalanche sont des exemples du jour de la capture.*

## Ce que fait MyRando

- **Se repérer :** position, boussole et navigation sur une trace GPX, avec la distance et le dénivelé restants.
- **Enregistrer sa sortie**, même écran éteint, puis revoir ses statistiques, l'exporter ou la partager.
- **Partir sans réseau :** cartes OpenTopoMap et IGN à télécharger avant le départ.
- **Préparer :** météo, bulletin avalanche, sentiers IGN, itinéraires Camptocamp et Visorando.
- **Voir le relief** en 3D.

Pas de compte à créer : tes sorties restent sur ton téléphone.

## Installer l'appli

### Sur Android

1. Sur le téléphone, ouvre la page [Releases](../../releases/latest) et télécharge le fichier `.apk`.
2. Ouvre-le, autorise l'installation si Android le demande, puis touche **Installer**.

[Guide Android détaillé](docs/installer-android.md)

### Sur iPhone

Le plus simple est de passer par un ordinateur, **PC Windows ou Mac**, avec un câble et un compte Apple gratuit. La méthode est la même sur les deux.

**N'importe quel ordinateur convient**, fixe ou portable, de n'importe quelle marque : un PC sous Windows 10 ou 11, ou un Mac. Il faut juste avoir le droit d'y installer des logiciels, ce qui est souvent bloqué sur un PC de travail.

1. Sur un PC, installe iTunes, iCloud et Sideloadly avec les liens de [sideloadly.io](https://sideloadly.io). Sur un Mac, installe seulement Sideloadly.
   - **Pourquoi iTunes ?** Il permet au PC de reconnaître l'iPhone branché.
   - **Pourquoi iCloud ?** Il permet à Sideloadly de se connecter à ton compte Apple, qui signe l'appli.
   - **Pourquoi ces liens-là ?** Sideloadly a besoin des versions « web » d'Apple. Celles du Microsoft Store ne conviennent pas : désinstalle-les d'abord si tu les as.
2. Télécharge le fichier `.ipa` sur la page [Releases](../../releases/latest).
3. Branche l'iPhone, glisse le fichier dans Sideloadly, entre ton compte Apple et clique sur **Start**.
4. Sur l'iPhone, touche **Faire confiance** dans **Réglages > Général > VPN et gestion de l'appareil**, puis active le **Mode développeur** dans **Réglages > Confidentialité et sécurité**.

**[Guide iPhone détaillé, pas à pas](docs/installer-iphone.md)**. À lire avant de commencer : il explique aussi quel compte Apple utiliser.

> **À refaire tous les 7 jours.** Avec un compte Apple gratuit, l'appli ne s'ouvre plus au bout de 7 jours. C'est une règle d'Apple. Réinstalle-la par-dessus, la veille d'une sortie : tes données sont gardées si tu ne supprimes pas l'appli.

## Où en est la version iPhone

Le code est adapté et testé automatiquement, mais **il n'a pas encore tourné sur un vrai iPhone**. Le GPS écran éteint en montagne ne peut se vérifier que sur le terrain. Avant de compter dessus, suis la [liste d'essais sur iPhone](docs/tester-iphone.md).

<img src="docs/images/appli-iphone.jpg" alt="MyRando ouverte dans un iPhone simulé" width="220">

*MyRando dans un iPhone simulé.*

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
| `ios/` | Le projet iPhone. GitHub s'en sert pour fabriquer le fichier `.ipa` |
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
