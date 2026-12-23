# Fabriquer l'APK Android

Ce guide sert à la personne qui publie une nouvelle version. Pour seulement installer MyRando, l'APK est déjà prêt : [Installer sur Android](installer-android.md).

## 1. Préparer le PC (une seule fois)

1. Installe [Node.js](https://nodejs.org), version 24 ou plus récente.
2. Installe la dernière version d'[Android Studio](https://developer.android.com/studio). Au premier lancement, accepte l'installation standard.

## 2. Récupérer le projet

Sur la page GitHub du projet : bouton vert **Code** > **Download ZIP**. Décompresse le fichier dans un dossier simple, par exemple `C:\MyRando`.

## 3. Fabriquer l'APK

1. Double-clique sur `preparer-android.bat`. La première fois, compte quelques minutes. À la fin, Android Studio s'ouvre.
   Sur Mac ou Linux, tape plutôt dans un terminal : `npm install`, puis `npm run android`, puis `npx cap open android`.
2. Attends la fin de la barre de progression en bas d'Android Studio.
3. Dans le menu d'Android Studio, lance **Build > Generate App Bundles or APKs > Generate APKs**.
4. Quand c'est fini, clique sur **locate** dans la notification. Le fichier s'appelle `app-debug.apk`. Sinon, il est dans `android\app\build\outputs\apk\debug`.

## 4. Le publier

1. Renomme le fichier avec sa version, par exemple `MyRando-2.6.0.apk`.
2. Installe-le d'abord sur ton téléphone **par-dessus l'ancienne version**, pour vérifier que tes sorties sont toujours là.
3. Mets-le en ligne : [étape 7 du guide GitHub](publier-sur-github.md#étape-7--publier).

> **Fabrique toujours l'APK sur le même PC.** Android refuse une mise à jour qui n'a pas la même signature, et cette signature est propre à chaque PC (fichier `debug.keystore` du dossier `.android`). Si tu changes de PC, copie ce fichier, ou exporte d'abord tes sorties en GPX.

## Si ça bloque

| Message | Solution |
|---|---|
| `npm n'est pas reconnu` | Installe Node.js, puis redémarre le PC |
| Android Studio réclame un « SDK » | Accepte l'installation proposée, puis relance l'étape 3 |
