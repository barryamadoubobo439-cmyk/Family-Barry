# Application Android Family Barry

## Principe

- Dossier `mobile/` : projet **Capacitor 9.2** (`mobile/capacitor.config.json`), identifiant `com.familybarry.app`.
- L'application ouvre le site en ligne `https://family-barry-kohl.vercel.app/accueil` (`server.url`).
  **Toute mise à jour du site est immédiatement disponible dans l'application** ; un nouvel APK n'est nécessaire
  que si le code natif change (`mobile/android/app/src/main/java`, ressources, manifeste, icônes).
- Code natif (`mobile/android/app/src/main/java/com/familybarry/app/`) :
  - `MainActivity` : WebView Capacitor ;
  - `FamilyCallPlugin` : pont JavaScript ↔ natif (`getStatus`, `getToken` [jeton FCM], `requestNotifications`, `openSettings`) ;
  - `CallMessagingService` : réception des messages Firebase `type=call` / `type=call_end` ;
  - `CallNotifier` : notification d'appel « CallStyle », sonnerie en boucle (`res/raw/fb_ringtone.ogg`) ;
  - `IncomingCallActivity` : écran d'appel plein écran, même téléphone verrouillé ;
  - `CallActionReceiver` : boutons Décrocher / Refuser (refus via `/api/native/decline`).
- Version actuelle : **versionCode 2, versionName « 2.0 »** (`mobile/android/app/build.gradle`).
- APK publié : `public/android/family-barry.apk` (7 995 599 octets), proposé dans **Profil** aux membres sur Android
  (`src/components/android-app-card.tsx`). Téléchargement réservé aux membres connectés.

## Prérequis de compilation (vérifiés dans l'environnement de développement)

| Outil | Version |
|---|---|
| JDK | 21 (OpenJDK 21.0.13) |
| SDK Android | plateforme `android-37`, build-tools 37.0.0 (`compileSdk 37`, `targetSdk 37`, `minSdk 26`) |
| Node.js | **24 ou plus** pour la CLI Capacitor 9 (`cap sync` refuse Node 22). Avec un autre Node : `npx -y node@24 node_modules/@capacitor/cli/bin/capacitor sync android` |
| Gradle | wrapper fourni (`mobile/android/gradlew`) |

`mobile/android/local.properties` (non versionné) contient `sdk.dir=<chemin du SDK Android>`.

## Compiler

```sh
cd mobile
npm ci                      # installe @capacitor/android, cli, core 9.2.0
npx cap sync android        # OBLIGATOIRE : copie la configuration (server.url) dans app/src/main/assets
                            # (dossier ignoré par Git ; sans cette étape l'APK est inutilisable)
cd android
./gradlew assembleRelease   # APK signé si keystore.properties est présent
# Résultat : mobile/android/app/build/outputs/apk/release/app-release.apk
```

Vérifié le 17/12/2026 sur un clone vierge : `npm ci` + `cap sync` (Node 24) + `assembleRelease` avec la clé
restaurée produisent un APK de 7 995 599 octets, avec la même liste de fichiers et la même signature que l'APK publié.

Sans `keystore.properties`, Gradle produit un APK **non signé** (inutilisable pour une mise à jour).
Pour un essai rapide : `./gradlew assembleDebug` (APK de débogage, signé avec la clé de débogage).

## Signature : LA clé à ne jamais perdre

| Élément | Valeur (non secrète) |
|---|---|
| Fichier | `mobile/android/release/family-barry.jks` (non versionné) |
| Paramètres | `mobile/android/keystore.properties` (non versionné) : `storeFile`, `storePassword`, `keyAlias`, `keyPassword` |
| Alias | `family-barry` |
| Algorithme | RSA 4096 bits, SHA384withRSA |
| Titulaire | CN=Family Barry, O=Famille Barry, C=GN |
| Validité | 15/12/2026 → 21/11/2126 |
| Empreinte SHA-256 | `2A:9F:D2:C4:2B:03:4E:51:3F:BE:BB:AF:E6:A9:62:6D:D6:C2:A2:E2:00:62:CF:35:22:D9:21:1B:E6:16:B9:9D` |

**Pourquoi c'est critique** : Android n'installe une mise à jour par-dessus l'application existante que si elle est
signée avec **la même clé**. Clé perdue = chaque membre devra désinstaller l'application et installer une nouvelle
version (réglages perdus, nouvelle autorisation des notifications).

**État au 17/12/2026 : la clé et ses mots de passe n'existent QUE dans le conteneur de développement Claude Code,
qui est temporaire.** Ils doivent être récupérés et rangés comme indiqué ci-dessous.

Sauvegarde sûre :
1. Récupérer `family-barry.jks` et `keystore.properties`.
2. Les ranger dans un gestionnaire de mots de passe (pièces jointes chiffrées) **et** sur une clé USB chiffrée.
3. Ne jamais les mettre dans GitHub (dépôt public), dans un e-mail non chiffré ou dans l'archive du code.
4. Vérifier une copie : `keytool -list -v -keystore family-barry.jks` doit afficher l'empreinte SHA-256 ci-dessus.

Pour restaurer : copier `family-barry.jks` dans `mobile/android/release/` et `keystore.properties` dans `mobile/android/`.

## Firebase (sonnerie native)

- Le code est prêt (`firebase-messaging`, `CallMessagingService`, `src/lib/fcm.ts`), mais **Firebase n'est pas
  configuré** :
  - `mobile/android/app/google-services.json` est **absent** → le plugin Google Services n'est pas appliqué et
    l'APK 2.0 publié ne reçoit pas de messages FCM ;
  - la variable Vercel `FIREBASE_SERVICE_ACCOUNT` est **absente** → le serveur n'envoie pas de messages FCM.
- Conséquence : sur Android, la sonnerie passe par les **notifications Web Push** (comme sur le navigateur), sans
  écran d'appel plein écran natif.
- Pour activer : créer un projet Firebase, ajouter l'application Android `com.familybarry.app`, télécharger
  `google-services.json` dans `mobile/android/app/`, générer une clé de compte de service (JSON) et la placer dans la
  variable Vercel `FIREBASE_SERVICE_ACCOUNT`, recompiler l'APK (versionCode + 1), le publier, redéployer.
  `google-services.json` n'est pas un secret fort mais reste hors du dépôt public par prudence (déjà ignoré par
  `mobile/android/.gitignore`).

## Publier une nouvelle version

1. Augmenter `versionCode` (entier, +1) et `versionName` dans `mobile/android/app/build.gradle`.
2. `./gradlew assembleRelease`.
3. Vérifier la signature : `apksigner verify --print-certs app-release.apk` → même empreinte SHA-256.
4. Copier vers `public/android/family-barry.apk`, mettre à jour le texte de version dans
   `src/components/android-app-card.tsx`, commit, push : Vercel publie.
5. Les membres installent par-dessus depuis Profil.

## Icônes et écran de démarrage

Icônes `mipmap-*` (adaptatives, fond `ic_launcher_background.png`, couleur `#6A3EF0`), écrans de démarrage
`drawable*/splash.png` (dégradé « aurore » avec logo centré).
