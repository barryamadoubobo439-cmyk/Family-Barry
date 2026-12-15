# Sonnerie des appels Family Barry

Déposez ici le fichier de la sonnerie officielle, **sous ce nom exact** :

    ressources/sonnerie/sonnerie-appel.wav

(Les formats `.mp3`, `.m4a`, `.ogg` et `.flac` sont aussi acceptés, avec le même nom : `sonnerie-appel.mp3`, etc.
Ne laissez qu'un seul fichier `sonnerie-appel.*` dans ce dossier.)

Puis lancez, à la racine du projet (ffmpeg doit être installé) :

    npm run sonnerie

Le script :

1. coupe la sonnerie à 30 s maximum et règle son volume ;
2. crée `public/sounds/sonnerie-appel.mp3` (sonnerie dans l'application, Android et iPhone) ;
3. crée `mobile/android/app/src/main/res/raw/fb_ringtone.ogg` (sonnerie de l'application Android native) ;
4. met à jour `src/lib/ringtone.ts` et `mobile/android/app/src/main/res/values/ringtone.xml`
   (numéro de version : les téléphones prennent la nouvelle sonnerie sans rien réinstaller côté web,
   et Android crée un nouveau canal de notification avec le nouveau son).

Ensuite : publier le site (commit + push), et reconstruire l'APK Android pour l'application native.

La sonnerie actuelle de ce dossier est **temporaire** (créée pour les tests, libre de droits).
