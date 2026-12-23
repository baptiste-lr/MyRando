# Installer MyRando sur iPhone

Sur Android, on ouvre un fichier et c'est installé. Apple ne le permet pas : hors App Store, chaque appli doit être **signée**, c'est-à-dire liée à un compte Apple, par un ordinateur. Ce guide montre comment le faire gratuitement.

> **Version à l'essai.** MyRando n'a pas encore tourné sur un vrai iPhone. Fais la [liste d'essais](tester-iphone.md) avant de compter dessus en montagne.

## Choisir sa méthode

- [Méthode 1 : avec un Mac](#méthode-1--avec-un-mac). C'est la méthode officielle d'Apple, à préférer si tu as accès à un Mac.
- [Méthode 2 : avec un PC Windows](#méthode-2--avec-un-pc-windows). Elle passe par un logiciel tiers, Sideloadly.

| | Avec un Mac | Avec un PC Windows |
|---|---|---|
| Logiciel | Xcode, d'Apple | Sideloadly, un logiciel tiers |
| iPhone | iOS 17 ou plus récent | iOS 16 ou plus récent |
| Première installation | Plus longue (Xcode est très lourd) | Plus courte |
| Chaque semaine | Brancher l'iPhone, un clic | Brancher l'iPhone, un clic |

## Les règles d'Apple avec un compte gratuit

- **L'appli marche 7 jours.** Ensuite elle ne s'ouvre plus, et il faut la réinstaller : [voir plus bas](#réinstaller-tous-les-7-jours).
- 3 iPhone au maximum, et 3 applis installées de cette façon par iPhone.
- Pour éviter tout ça, Apple vend un compte développeur à 99 $ par an : [voir la fin du guide](#avec-le-compte-payant-99--par-an).

Source : [Apple, comparaison des comptes](https://developer.apple.com/support/compare-memberships).

---

## Méthode 1 : avec un Mac

**Il te faut :** un Mac sous macOS 26.6 ou plus récent ([exigence de Xcode 27](https://developer.apple.com/support/xcode/)), un iPhone sous iOS 17 ou plus récent, un câble et un compte Apple.

### 1. Préparer le Mac (une seule fois)

1. Installe **Xcode** 27 depuis l'App Store. C'est gratuit, mais très lourd : prévois du temps. Ouvre-le une fois et accepte l'installation des composants pour **iOS**.
2. Installe [Node.js](https://nodejs.org), version 24 ou plus récente.
3. Dans Xcode, ouvre **Xcode > Settings > Accounts** (« Apple Accounts » selon la version), clique sur **+** et connecte ton compte Apple.

### 2. Récupérer et préparer le projet

1. Sur la page GitHub du projet : bouton vert **Code** > **Download ZIP**, puis décompresse le fichier. Garde ce dossier, il resservira chaque semaine.
2. Ouvre l'appli **Terminal** du Mac.
3. Tape `bash` suivi d'un espace, puis fais glisser le fichier `preparer-iphone.sh` dans la fenêtre et appuie sur Entrée.
4. À la fin, Xcode s'ouvre avec le projet.

### 3. Signer l'appli avec ton compte (une seule fois)

1. Dans la colonne de gauche de Xcode, clique sur **App**, tout en haut.
2. Au centre, sous **Targets**, choisis **App**, puis l'onglet **Signing & Capabilities**.
3. Coche **Automatically manage signing**. Dans **Team**, choisis ton nom suivi de « (Personal Team) ».
4. Si Xcode dit que l'identifiant n'est pas disponible, change **Bundle Identifier**, par exemple en `fr.tonprenom.myrando`. **Garde ensuite toujours le même**, sinon l'iPhone installera une deuxième appli, vide.

<!-- capture : images/xcode-signature.png -->

### 4. Installer sur l'iPhone

1. Branche l'iPhone au Mac. Sur l'iPhone, touche **Se fier** et entre ton code.
2. En haut de Xcode, choisis ton iPhone comme destination.
3. Active le mode développeur sur l'iPhone : **Réglages > Confidentialité et sécurité > Mode développeur**. L'iPhone redémarre, puis demande de confirmer. Si ce réglage n'apparaît pas, laisse l'iPhone branché avec Xcode ouvert.
4. Dans Xcode, clique sur le bouton ▶.
5. La première fois, l'iPhone affiche « Développeur non approuvé ». Va dans **Réglages > Général > VPN et gestion de l'appareil**, touche ton compte Apple, puis **Faire confiance**. Relance avec ▶.

<!-- capture : images/iphone-faire-confiance.png -->

MyRando est installée, tu peux débrancher l'iPhone. Passe aux [réglages de l'iPhone](#régler-liphone).

---

## Méthode 2 : avec un PC Windows

GitHub fabrique l'appli sur un Mac à ta place. [Sideloadly](https://sideloadly.io) la signe ensuite avec ton compte Apple et l'installe.

> **À savoir :** Sideloadly n'est pas un logiciel d'Apple, et il te demande ton identifiant et ton mot de passe Apple. Il [dit ne les envoyer qu'à Apple](https://sideloadly.io/faq), mais ce projet ne peut pas le garantir. Le plus prudent est de créer un compte Apple gratuit réservé à ça, et pas d'utiliser ton compte principal.

**Il te faut :** un PC Windows, un iPhone sous iOS 16 ou plus récent, un câble et un compte Apple.

### 1. Préparer le PC (une seule fois)

1. Installe iTunes et iCloud avec les liens « web » donnés sur [sideloadly.io](https://sideloadly.io). Les versions du Microsoft Store posent problème : désinstalle-les d'abord si tu les as.
2. Installe Sideloadly depuis le même site.

### 2. Télécharger l'appli

Ouvre la page [Releases](../../../releases/latest). Sous **Assets**, télécharge le fichier qui finit par `.ipa` et garde-le : il resservira chaque semaine.

### 3. Installer sur l'iPhone

<!-- capture : images/sideloadly.png -->

1. Branche l'iPhone au PC, puis touche **Se fier** sur l'iPhone.
2. Ouvre Sideloadly, fais glisser le fichier `.ipa` dedans, entre ton compte Apple et clique sur **Start**.
3. Sur l'iPhone, va dans **Réglages > Général > VPN et gestion de l'appareil**, touche ton compte Apple, puis **Faire confiance**.
4. Active **Réglages > Confidentialité et sécurité > Mode développeur**. L'iPhone redémarre, puis demande de confirmer.

---

## Régler l'iPhone

À l'ouverture, MyRando doit ressembler à ceci :

<img src="images/appli-iphone.jpg" alt="Premier écran de MyRando sur un iPhone simulé" width="240">

Au premier usage du GPS, l'iPhone demande l'accès à ta position :

1. Choisis **Autoriser lorsque l'app est active** et laisse **Position exacte** activée.
2. Si l'iPhone propose ensuite **Toujours autoriser**, accepte.

<!-- capture : images/iphone-position.png -->

Tu peux vérifier dans **Réglages > Confidentialité et sécurité > Service de localisation > MyRando**.

**Pendant une sortie :**

- Tu peux verrouiller l'iPhone ou changer d'appli. L'iPhone affiche un indicateur de position : c'est normal.
- **Ne ferme pas MyRando en la balayant vers le haut** : l'enregistrement s'arrêterait.

Avant la première vraie rando, fais la [liste d'essais](tester-iphone.md).

---

## Réinstaller tous les 7 jours

**Ne supprime jamais MyRando de l'iPhone.** On réinstalle par-dessus : tes sorties et tes cartes sont gardées. Supprimer l'appli efface tout, y compris ses fichiers GPX.

**Avec un Mac :**

1. Branche l'iPhone au Mac.
2. Ouvre le même projet dans Xcode (**File > Open Recent**).
3. Clique sur ▶. C'est reparti pour 7 jours.

**Avec un PC Windows :**

1. Branche l'iPhone et ouvre Sideloadly.
2. Remets le même fichier `.ipa`, avec **le même compte Apple**, et clique sur **Start**.

Sideloadly propose aussi un renouvellement automatique quand le PC est allumé et détecte l'iPhone. Vérifie quand même la veille d'une sortie.

**Conseils :**

- Réinstalle **la veille d'une rando**, même s'il reste des jours. Le délai repart à 7 jours.
- Pour une rando de plusieurs jours, compte bien : une appli expirée ne se rouvre pas sans ordinateur.
- Si l'appli a expiré, tes GPX restent accessibles dans **Fichiers > Sur mon iPhone > MyRando**.

## Mettre à jour vers une nouvelle version

- **Mac :** télécharge le nouveau ZIP et refais les étapes 2 à 4, avec le même compte et le même **Bundle Identifier**.
- **Windows :** télécharge le nouveau `.ipa` et refais l'étape 3 avec le même compte.

## Si ça bloque

| Message | Solution |
|---|---|
| « Développeur non approuvé » | **Réglages > Général > VPN et gestion de l'appareil** > ton compte > **Faire confiance** |
| L'appli ne s'ouvre plus | Les 7 jours sont passés : réinstalle, sans supprimer l'appli |
| Xcode : `No account for team` ou `Signing requires a development team` | Refais l'étape 3 de la méthode Mac |
| Xcode : `Missing package product` | Relance `preparer-iphone.sh`, puis **File > Packages > Reset Package Caches** |
| `maximum number of apps` | Déjà 3 applis de ce type sur l'iPhone : retires-en une autre que MyRando |
| Sideloadly ne voit pas l'iPhone | Réinstalle iTunes et iCloud en version « web », puis redémarre le PC |

## Avec le compte payant (99 $ par an)

Le [programme développeur d'Apple](https://developer.apple.com/programs/) évite la réinstallation chaque semaine. Avec TestFlight, l'appli de test d'Apple, tu invites tes amis par un lien et chaque version marche 90 jours. Le projet reste le même, il faut juste choisir l'équipe payante dans **Team**.

## Les mots à connaître

| Mot | Ce que ça veut dire |
|---|---|
| **Xcode** | Le logiciel gratuit d'Apple pour fabriquer et installer des applis |
| **IPA** | Le fichier d'une appli iPhone, l'équivalent de l'APK d'Android |
| **Signer** | Lier l'appli à un compte Apple pour que l'iPhone accepte de l'ouvrir |
| **Bundle Identifier** | Le nom unique de l'appli. S'il change, l'iPhone croit que c'est une autre appli |
| **Mode développeur** | Le réglage de l'iPhone qui autorise les applis installées depuis un ordinateur |
