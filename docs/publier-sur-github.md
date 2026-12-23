# Mettre MyRando sur GitHub, pas à pas

Tout se fait sur le site [github.com](https://github.com), dans le navigateur de ton PC. Pas de logiciel GitHub à installer.

## Étape 1 : préparer

1. Décompresse `MyRando-2.6.0-pour-github.zip` : clic droit, puis **Extraire tout**. Tu obtiens deux dossiers, `envoi-1` et `envoi-2`.
2. Connecte-toi à GitHub et ouvre [Settings > Emails](https://github.com/settings/emails). Coche **Keep my email addresses private**, sinon ton adresse mail peut être visible dans tes envois.

**Pourquoi deux dossiers ?** Le site accepte 100 fichiers au maximum par envoi, et le projet en a plus.

## Étape 2 : créer le dépôt

Si ton dépôt vide est déjà créé, passe à l'étape 3.

1. Ouvre [github.com/new](https://github.com/new).
2. **Repository name** : `MyRando`.
3. Choisis **Private** pour commencer. Tu le passeras en public à l'étape 7.
4. N'ajoute **ni README, ni .gitignore, ni licence** : le projet a déjà ce qu'il faut.
5. Clique sur **Create repository**.

## Étape 3 : envoyer les fichiers

**Premier envoi : les projets Android et iPhone**

1. Sur la page du dépôt vide, clique sur le lien **uploading an existing file**. S'il n'y est pas : **Add file > Upload files**.
2. Ouvre le dossier `envoi-1` sur ton PC. Sélectionne **tout ce qu'il contient** (Ctrl + A) : les dossiers `android` et `ios`.
3. Fais-les glisser dans la page GitHub, et attends que tous les fichiers soient chargés.
4. Dans la case du message, écris `Projets Android et iPhone`.
5. Laisse **Commit directly to the main branch** si ce choix s'affiche, puis clique sur **Commit changes**.

**Deuxième envoi : l'appli, les guides et le reste**

1. Sur la page du dépôt, clique sur **Add file > Upload files**.
2. Ouvre `envoi-2`, sélectionne tout (Ctrl + A) et fais glisser dans la page.
3. Message : `MyRando 2.6.0`, puis **Commit changes**.

> Fais glisser le **contenu** de `envoi-1` et `envoi-2`, pas les dossiers eux-mêmes. Utilise le glisser-déposer : le bouton « choose your files » ne prend pas les dossiers.

## Étape 4 : vérifier que tout est là

Sur la page du dépôt, tu dois voir ces dossiers, et le README affiché en dessous :

`.github` · `android` · `docs` · `ios` · `outils` · `rando-app` · `tests`

**Il manque `.github` ?** Le navigateur l'a laissé de côté. Ajoute-le à la main :

1. **Add file > Create new file**.
2. Comme nom, tape exactement `.github/workflows/verifier.yml`. Les `/` créent les dossiers.
3. Sur ton PC, ouvre `envoi-2\.github\workflows\verifier.yml` avec le Bloc-notes, copie tout et colle-le dans la page.
4. Clique sur **Commit changes**.

S'il manque `.gitignore` ou `.gitattributes`, ce n'est pas grave.

## Étape 5 : récupérer l'appli iPhone

GitHub la fabrique tout seul après le deuxième envoi.

1. Ouvre l'onglet **Actions**, puis l'exécution la plus récente. Rond jaune : en cours. Coche verte : réussi. Croix rouge : échec.
2. Quand c'est vert, descends jusqu'à **Artifacts** et télécharge **MyRando-iPhone**.
3. Décompresse-le : tu obtiens `MyRando-iPhone.ipa`.

**C'est rouge ?** Clique sur la ligne en échec, fais une capture du message et arrête-toi là, le temps de corriger.

## Étape 6 : fabriquer l'APK

Fais-le sur le **même PC** que d'habitude, sinon Android refusera la mise à jour.

1. Sur la page du dépôt : bouton vert **Code > Download ZIP**, puis décompresse, par exemple dans `C:\MyRando`.
2. Double-clique sur `preparer-android.bat`. Il ouvre Android Studio à la fin.
3. Dans Android Studio : **Build > Generate App Bundles or APKs > Generate APKs**, puis **locate**.
4. Renomme `app-debug.apk` en `MyRando-2.6.0.apk`.
5. Installe-le sur ton téléphone **par-dessus** l'ancienne version, et vérifie que tes sorties sont toujours là.

## Étape 7 : publier

**Mettre les deux fichiers en téléchargement**

1. Sur la page du dépôt, à droite : **Releases > Create a new release**.
2. **Tag** : tape `v2.6.0` et choisis de le créer. **Titre** : `MyRando 2.6.0`.
3. Description : « Android : télécharge le fichier .apk. iPhone : télécharge le fichier .ipa et suis le guide, version à l'essai. »
4. Fais glisser `MyRando-2.6.0.apk` et `MyRando-iPhone.ipa` dans la zone des fichiers, et attends la fin du chargement.
5. Ne coche pas **Set as a pre-release**, puis clique sur **Publish release**.

**Ouvrir le dépôt à tes potes**

- **En privé**, seules les personnes invitées y ont accès, avec un compte GitHub : **Settings > Collaborators**.
- **En public**, tout le monde peut lire les guides, télécharger l'appli et voir le code : **Settings > General**, tout en bas, **Danger Zone > Change visibility**.

## Étape 8 : ajouter les captures d'écran

1. Ouvre le dossier `docs/images` du dépôt. Le fichier `LISEZMOI.md` donne le nom et la place de chaque capture.
2. **Add file > Upload files**, dépose les images, puis **Commit changes**.
3. Ouvre le guide concerné, clique sur le crayon, et remplace la ligne `<!-- capture : … -->` par l'image, comme expliqué dans `LISEZMOI.md`.

**Avant d'envoyer**, cache ton adresse mail, ton compte Apple et les traces qui partent de chez toi.

## Plus tard : mettre à jour

- **Une petite correction :** ouvre le fichier sur le site, clique sur le crayon, modifie, puis **Commit changes**.
- **Plusieurs fichiers :** va dans le bon dossier, puis **Add file > Upload files**. Un fichier du même nom est remplacé.
- **Une nouvelle version :** change le numéro dans `rando-app/app.js` et `rando-app/sw.js`, puis refais les étapes 5 à 7.

**À ne jamais mettre en ligne :** un mot de passe, ta clé Météo-France, le fichier `debug.keystore`, ou le dossier `node_modules`.
