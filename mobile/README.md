# Application Android Family Barry

Application native qui affiche le site Family Barry (https://family-barry-kohl.vercel.app) et ajoute
ce qu'une application web ne peut pas faire : **sonnerie continue et écran d'appel plein écran**,
même téléphone verrouillé (Firebase Cloud Messaging, notification d'appel « CallStyle »,
intention plein écran).

Les pages viennent du site : une mise à jour du site s'applique sans réinstaller l'application.
Un nouvel APK n'est nécessaire que si le code Android (`android/app/src/main/java`) change.

## Fonctionnement des appels

1. `startCall` (serveur) envoie un message Firebase `type=call` (priorité haute, 40 s) au téléphone appelé.
2. `CallMessagingService` → `CallNotifier.showIncoming` : notification d'appel qui sonne en boucle
   (`FLAG_INSISTENT`, sonnerie du téléphone) et ouvre `IncomingCallActivity` en plein écran.
3. « Décrocher » ouvre `/appels?appel=…&repondre=1` dans l'application ; « Refuser » appelle
   `/api/native/decline` avec le jeton de refus propre à l'appel.
4. Appel annulé ou sans réponse : message `type=call_end` → la sonnerie s'arrête, « Appel manqué ».

## Configuration

- `android/app/google-services.json` : fichier du projet Firebase (application `com.familybarry.app`).
- Variable Vercel `FIREBASE_SERVICE_ACCOUNT` : clé JSON du compte de service Firebase (serveur).
- Signature : `android/keystore.properties` + `android/release/family-barry.jks` (jamais dans le dépôt ;
  garder une copie : sans elle, une nouvelle version ne peut pas s'installer par-dessus l'ancienne).

## Compiler

Node 24 (Capacitor 9), JDK 21, SDK Android (plateforme 37, build-tools 37).

```sh
npm install
npx cap sync android
cd android && ./gradlew assembleRelease
# APK : android/app/build/outputs/apk/release/app-release.apk
# Publication : copier vers ../public/android/family-barry.apk (proposé dans Profil sur Android)
```
