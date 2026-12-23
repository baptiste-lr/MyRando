# Installer MyRando sur Android

Tu télécharges un fichier APK et tu l'ouvres sur ton téléphone. Pas besoin d'ordinateur, et l'installation n'expire pas.

**Il te faut :** un téléphone sous Android 8 ou plus récent.

## 1. Télécharger l'appli

1. Sur ton téléphone, ouvre la page [Releases](../../../releases/latest).
2. Sous **Assets**, touche le fichier qui finit par `.apk`.
3. Si le navigateur prévient que ce type de fichier peut être dangereux, choisis de le télécharger quand même. Android affiche ce message pour toute appli qui ne vient pas du Play Store.

## 2. L'installer

1. Ouvre le fichier téléchargé.
2. La première fois, Android bloque l'installation. Touche **Paramètres**, active **Autoriser cette source**, puis reviens en arrière.
3. Touche **Installer**. Si Play Protect affiche un avertissement, choisis d'installer quand même.

<!-- capture : images/android-autoriser-source.png -->
<!-- capture : images/android-installer.png -->

Les noms des menus changent un peu selon la marque du téléphone.

## 3. Régler le téléphone

- **Position :** au premier usage, choisis la position **exacte**, « lorsque l'appli est active ».
- **Batterie :** va dans **Paramètres > Applications > MyRando > Batterie** et choisis **Non restreinte**. Sans ça, certains téléphones, surtout Samsung, coupent le GPS quand l'écran est éteint.

## 4. Vérifier que tout marche

Ouvre MyRando et charge une trace GPX. Tu dois voir la trace sur la carte et son profil en dessous :

<img src="images/appli-carte.jpg" alt="Trace chargée dans MyRando sur Android" width="240">

Avant de partir, télécharge la zone dans **Menu > Cartes hors-ligne** :

<img src="images/appli-hors-ligne.jpg" alt="Écran Cartes hors-ligne" width="240">

## Mettre à jour

Télécharge le nouvel APK et installe-le **par-dessus l'ancien**, sans désinstaller. Tes sorties et tes cartes sont gardées.

## Si ça bloque

| Problème | Solution |
|---|---|
| « Application non installée » pendant une mise à jour | L'APK n'a pas la même signature que l'ancien. **Avant de désinstaller**, exporte tes sorties en GPX : la désinstallation efface tout |
| Des trous dans la trace, écran éteint | Vérifie le réglage de la batterie |
| Pas de position | Vérifie que la localisation du téléphone est allumée et que MyRando a accès à la position exacte |

Tu veux fabriquer l'APK toi-même ? [Voir le guide](fabriquer-apk.md).
