# Installer MyRando sur iPhone

Sur Android, on ouvre un fichier et c'est installé. Apple ne le permet pas : hors App Store, chaque appli doit être **signée**, c'est-à-dire liée à un compte Apple, par un ordinateur. Ici, on le fait gratuitement avec un **PC Windows ou un Mac** et un logiciel, [Sideloadly](https://sideloadly.io).

**En bref :** tu télécharges le fichier `.ipa`, tu branches l'iPhone à l'ordinateur, et Sideloadly installe l'appli. Pas besoin de Xcode. Si tu as un Mac et que tu préfères n'utiliser que des outils d'Apple, [la méthode Xcode est en bas de page](#en-option--avec-un-mac-et-xcode).

> **Version à l'essai.** MyRando n'a pas encore tourné sur un vrai iPhone. Fais la [liste d'essais](tester-iphone.md) avant de compter dessus en montagne.

**Juste envie de voir à quoi ça ressemble ?** [Ouvre la démo](https://baptiste-lr.github.io/MyRando/rando-app/) dans Safari : rien à installer.

**Il te faut :**

- **n'importe quel ordinateur**, fixe ou portable, de n'importe quelle marque : un PC sous Windows 10 ou 11, ou un Mac. Tu dois avoir le droit d'y installer des logiciels, ce qui est souvent bloqué sur un PC de travail ;
- un iPhone sous iOS 16 ou plus récent, et son câble ;
- un compte Apple gratuit.

## Les règles d'Apple avec un compte gratuit

- **L'appli marche 7 jours.** Ensuite elle ne s'ouvre plus, et il faut la réinstaller : [voir plus bas](#5-réinstaller-tous-les-7-jours).
- 3 applis installées de cette façon au maximum par iPhone.
- Pour éviter tout ça, Apple vend un compte développeur à 99 $ par an : [voir plus bas](#avec-le-compte-payant-99--par-an).

Sources : [Apple, comparaison des comptes](https://developer.apple.com/support/compare-memberships) et [questions fréquentes de Sideloadly](https://sideloadly.io/faq).

---

## 1. Préparer l'ordinateur (une seule fois)

**Sur un Mac :** télécharge **Sideloadly** pour macOS sur [sideloadly.io](https://sideloadly.io) et installe-le. C'est tout.

**Sur un PC Windows :**

1. Si tu as déjà iTunes ou iCloud venant du **Microsoft Store**, désinstalle-les.
2. Installe [iTunes, version web](https://www.apple.com/itunes/download/win64).
3. Installe [iCloud, version web](https://updates.cdn-apple.com/2020/windows/001-39935-20200911-1A70AA56-F448-11EA-8CC0-99D41950005E/iCloudSetup.exe).
4. Télécharge **Sideloadly** pour Windows sur [sideloadly.io](https://sideloadly.io) et installe-le.
5. Redémarre le PC.

Les liens iTunes et iCloud sont ceux donnés par Sideloadly, et ils mènent aux serveurs d'Apple. S'ils ne marchent plus, prends ceux de [sideloadly.io](https://sideloadly.io).

**Pourquoi installer iTunes et iCloud ?** Sideloadly se sert de morceaux d'Apple que Windows n'a pas :

| Logiciel | À quoi il sert ici |
|---|---|
| **iTunes** | Il apporte ce qu'il faut pour que le PC reconnaisse l'iPhone branché |
| **iCloud** | Il apporte ce qu'il faut pour se connecter à ton compte Apple, qui signe l'appli |

Il suffit de les installer : pas besoin d'y mettre ta musique ni tes photos.

**Pourquoi ces liens-là précisément ?** Le Microsoft Store propose d'autres versions d'iTunes et d'iCloud, avec lesquelles Sideloadly ne marche pas bien. Il demande les versions « web ».

> **À savoir :** Sideloadly n'est pas un logiciel d'Apple, et il te demande ton identifiant et ton mot de passe Apple. Il [dit ne les envoyer qu'à Apple](https://sideloadly.io/faq), mais ce projet ne peut pas le garantir. Le plus prudent est de créer un compte Apple gratuit réservé à ça, et pas d'utiliser ton compte principal.

## 2. Télécharger l'appli

Sur l'ordinateur, ouvre la page [Releases](../../../releases/latest). Sous **Assets**, télécharge le fichier qui finit par `.ipa` et garde-le : il resservira chaque semaine.

## 3. Installer sur l'iPhone

**Sur l'ordinateur :**

1. Branche l'iPhone et déverrouille-le. Sur l'iPhone, touche **Se fier** et entre ton code.
2. Ouvre Sideloadly. Ton iPhone doit apparaître dans la liste des appareils.
3. Fais glisser le fichier `.ipa` dans la fenêtre.
4. Entre l'adresse de ton compte Apple, puis clique sur **Start**.
5. Entre le mot de passe et, si on te le demande, le code reçu sur un de tes appareils.
6. Attends que Sideloadly annonce la fin. L'icône MyRando est alors sur l'iPhone.

<!-- capture : images/sideloadly.png -->

**Sur l'iPhone, la première fois :**

1. Va dans **Réglages > Général > VPN et gestion de l'appareil**, touche ton compte Apple, puis **Faire confiance**.
2. Va dans **Réglages > Confidentialité et sécurité > Mode développeur**, tout en bas, et active-le. L'iPhone redémarre, puis demande de confirmer. Ce réglage n'apparaît parfois qu'une fois l'appli installée.
3. Ouvre MyRando.

<!-- capture : images/iphone-faire-confiance.png -->

---

## 4. Régler l'iPhone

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

## 5. Réinstaller tous les 7 jours

**Ne supprime jamais MyRando de l'iPhone.** On réinstalle par-dessus : tes sorties et tes cartes sont gardées. Supprimer l'appli efface tout, y compris ses fichiers GPX.

1. Branche l'iPhone à l'ordinateur et ouvre Sideloadly.
2. Remets le même fichier `.ipa`, avec **le même compte Apple**. Avec un autre compte, l'iPhone peut installer une deuxième appli, vide.
3. Clique sur **Start**. C'est reparti pour 7 jours.

Sideloadly propose aussi un renouvellement automatique, quand l'ordinateur est allumé et détecte l'iPhone. Vérifie quand même la veille d'une sortie.

**Conseils :**

- Réinstalle **la veille d'une rando**, même s'il reste des jours. Le délai repart à 7 jours.
- Pour une rando de plusieurs jours, compte bien : une appli expirée ne se rouvre pas sans ordinateur.
- Si l'appli a expiré, tes GPX restent accessibles dans **Fichiers > Sur mon iPhone > MyRando**.

## Mettre à jour vers une nouvelle version

Télécharge le nouveau `.ipa` dans [Releases](../../../releases/latest) et refais l'étape 3 avec le même compte Apple, sans supprimer l'appli.

## Si ça bloque

| Problème | Solution |
|---|---|
| Sideloadly ne voit pas l'iPhone | Déverrouille l'iPhone et touche **Se fier**. Sinon, sur PC, réinstalle iTunes et iCloud en version « web », puis redémarre le PC |
| « Développeur non approuvé » | **Réglages > Général > VPN et gestion de l'appareil** > ton compte > **Faire confiance** |
| L'iPhone réclame le mode développeur | **Réglages > Confidentialité et sécurité > Mode développeur** |
| L'appli ne s'ouvre plus | Les 7 jours sont passés : réinstalle, sans supprimer l'appli |
| `maximum number of apps` | Déjà 3 applis de ce type sur l'iPhone : retires-en une autre que MyRando |

## Avec le compte payant (99 $ par an)

Le [programme développeur d'Apple](https://developer.apple.com/programs/) évite la réinstallation chaque semaine. Avec TestFlight, l'appli de test d'Apple, tu invites tes amis par un lien et chaque version marche 90 jours. Le projet reste le même, il faut juste un Mac pour l'envoyer à Apple.

---

## En option : avec un Mac et Xcode

Cette méthode n'utilise que des outils d'Apple, mais elle est plus longue que Sideloadly. Tu n'en as pas besoin si tu as suivi les étapes ci-dessus.

**Il te faut :** un Mac sous macOS 26.6 ou plus récent ([exigence de Xcode 27](https://developer.apple.com/support/xcode/)), un iPhone sous iOS 17 ou plus récent, un câble et un compte Apple.

### A. Préparer le Mac (une seule fois)

1. Installe **Xcode** 27 depuis l'App Store. C'est gratuit, mais très lourd : prévois du temps. Ouvre-le une fois et accepte l'installation des composants pour **iOS**.
2. Installe [Node.js](https://nodejs.org), version 24 ou plus récente.
3. Dans Xcode, ouvre **Xcode > Settings > Accounts** (« Apple Accounts » selon la version), clique sur **+** et connecte ton compte Apple.

### B. Récupérer et préparer le projet

1. Sur la page GitHub du projet : bouton vert **Code** > **Download ZIP**, puis décompresse le fichier. Garde ce dossier, il resservira chaque semaine.
2. Ouvre l'appli **Terminal** du Mac.
3. Tape `bash` suivi d'un espace, puis fais glisser le fichier `preparer-iphone.sh` dans la fenêtre et appuie sur Entrée.
4. À la fin, Xcode s'ouvre avec le projet.

### C. Signer l'appli avec ton compte (une seule fois)

1. Dans la colonne de gauche de Xcode, clique sur **App**, tout en haut.
2. Au centre, sous **Targets**, choisis **App**, puis l'onglet **Signing & Capabilities**.
3. Coche **Automatically manage signing**. Dans **Team**, choisis ton nom suivi de « (Personal Team) ».
4. Si Xcode dit que l'identifiant n'est pas disponible, change **Bundle Identifier**, par exemple en `fr.tonprenom.myrando`. **Garde ensuite toujours le même**, sinon l'iPhone installera une deuxième appli, vide.

<!-- capture : images/xcode-signature.png -->

### D. Installer sur l'iPhone

1. Branche l'iPhone au Mac. Sur l'iPhone, touche **Se fier** et entre ton code.
2. En haut de Xcode, choisis ton iPhone comme destination.
3. Active le mode développeur sur l'iPhone : **Réglages > Confidentialité et sécurité > Mode développeur**. L'iPhone redémarre, puis demande de confirmer. Si ce réglage n'apparaît pas, laisse l'iPhone branché avec Xcode ouvert.
4. Dans Xcode, clique sur le bouton ▶.
5. La première fois, l'iPhone affiche « Développeur non approuvé ». Va dans **Réglages > Général > VPN et gestion de l'appareil**, touche ton compte Apple, puis **Faire confiance**. Relance avec ▶.

MyRando est installée. Passe aux [réglages de l'iPhone](#4-régler-liphone).

### Chaque semaine et pour les mises à jour

- **Tous les 7 jours :** branche l'iPhone, ouvre le même projet dans Xcode (**File > Open Recent**) et clique sur ▶.
- **Nouvelle version :** télécharge le nouveau ZIP et refais les étapes B à D, avec le même compte et le même **Bundle Identifier**.

### Si Xcode bloque

| Message | Solution |
|---|---|
| `No account for team` ou `Signing requires a development team` | Refais l'étape C |
| `Missing package product` | Relance `preparer-iphone.sh`, puis **File > Packages > Reset Package Caches** |

## Les mots à connaître

| Mot | Ce que ça veut dire |
|---|---|
| **IPA** | Le fichier d'une appli iPhone, l'équivalent de l'APK d'Android |
| **Sideloadly** | Le logiciel, pour Windows et Mac, qui signe le fichier IPA et l'installe sur l'iPhone |
| **Signer** | Lier l'appli à un compte Apple pour que l'iPhone accepte de l'ouvrir |
| **Mode développeur** | Le réglage de l'iPhone qui autorise les applis installées depuis un ordinateur |
| **Xcode** | Le logiciel d'Apple pour fabriquer des applis, seulement sur Mac |
| **Bundle Identifier** | Le nom unique de l'appli. S'il change, l'iPhone croit que c'est une autre appli |
