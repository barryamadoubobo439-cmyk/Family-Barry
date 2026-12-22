# État du projet au 17/12/2026

Production : https://family-barry-kohl.vercel.app — commit en ligne `daa9b41` avant cette sauvegarde (la sauvegarde
n'ajoute que de la documentation et des scripts, sans toucher au fonctionnement).
Données réelles : 5 comptes, 1 famille (relevé du 17/12/2026). Aucun compte de test restant.

## Vérifications effectuées pour cette sauvegarde (17/12/2026)

| Contrôle | Résultat |
|---|---|
| Clone vierge du dépôt → `npm ci` | OK (399 paquets) |
| `npm run build` (Next.js 16.5.1) | OK, toutes les routes compilées |
| `npx tsc --noEmit` (après build ou `next typegen`) | OK |
| `npm run lint` | OK |
| Android : `npm ci` + `cap sync` (Node 24) + `gradlew assembleRelease` avec la clé | OK : APK identique à celui publié (7 995 599 octets, mêmes fichiers, même empreinte de signature `2A:9F:D2:C4…B9:9D`, versionCode 2 / 2.0) |
| Schéma Supabase en direct ↔ migrations du dépôt | Équivalents (27 tables, 8 déclencheurs, 82 fonctions + 1 de la plateforme, toutes les politiques RLS) |
| Recherche de secrets (fichiers versionnés + tout l'historique Git, 20 commits) | Aucun secret trouvé (`scripts/sauvegarde/verifier-secrets.sh`) |
| Variables Vercel (noms seulement) | 7 configurées, 4 absentes (voir plus bas) |

## Fonctionnalités opérationnelles (testées lors des livraisons précédentes)

- **Compte** : inscription, connexion, mot de passe oublié, confirmation par e-mail, double authentification TOTP,
  codes de secours, appareils multiples, délai de sécurité 72 h, alertes de sécurité, « Ce n'était pas moi ».
- **Famille** : créer, rejoindre par code (8 caractères), renommer, quitter, rôles admin / membre, régénérer le code.
- **Accueil** : tableau de bord 2.0 (solde, tâches, courses, événements, messages, graphiques).
- **Messages** : texte, vocaux (jusqu'à 5 min, forme d'onde), photos (téléchargeables), fichiers (envoi et
  téléchargement, 20 Mo et 5 fichiers au plus par envoi, depuis le 19/12/2026), temps réel, « en train d'écrire »,
  suppression de ses messages.
- **Appels à deux** audio/vidéo : sonnerie, décrocher/refuser, micro, caméra, retourner la caméra, historique,
  relais TURN Cloudflare, notifications Web Push.
- **Réunions familiales** (appels de groupe, maillage WebRTC) : 12 en audio, 6 en vidéo, invitations qui sonnent
  (écran plein écran dans l'application, notification renvoyée toutes les 7 s pendant 45 s avec bouton « Rejoindre »,
  depuis le 22/12/2026), rejoindre en cours. Testé avec 3–4 navigateurs.
- **Finances** (GNF) : recettes, dépenses, solde, historique filtrable, détail d'opération, cotisations avec suivi par
  membre ; saisie réservée aux administrateurs.
- **Tâches**, **Courses**, **Agenda** : complets.
- **Profil** : prénom, photo de profil, thème clair/sombre, notifications, carte « Application Android ».
- **Administration** (admins) : statistiques de réunions, état du relais TURN, vérifications de configuration.
- **Espace fondateur** `/fondateur` : tableau de bord, utilisateurs, familles, signalements, journal (audit,
  incidents), paramètres de la plateforme, sécurité et transfert du statut de fondateur. Inaccessible (404) aux autres.
- **PWA** : installable, service worker, détection des nouvelles versions.
- **Application Android 2.0** : icône et écran de démarrage, charge le site en ligne, APK téléchargeable dans Profil.
- **Design « Aurore » 2.0** sur toutes les pages, mode clair/sombre.

## Fonctionnalités présentes dans le code mais inactives

| Fonction | Ce qui manque | Effet actuel |
|---|---|---|
| Sonnerie Android native (écran d'appel plein écran) | `mobile/android/app/google-services.json` + variable `FIREBASE_SERVICE_ACCOUNT` + nouvel APK | Les appels sonnent par Web Push uniquement |
| Assistant IA | `ANTHROPIC_API_KEY` (crédit prépayé) | Bouton Assistant masqué |
| Ménage planifié des réunions `/api/group-calls/sweep` | `CRON_SECRET`, `SUPABASE_SECRET_KEY`, pg_cron | Ménage fait lors de l'activité des membres (suffisant aujourd'hui) |

## Problèmes connus et risques

**Critiques (à traiter rapidement)**
1. **La clé de signature Android et ses mots de passe n'existent que dans le conteneur Claude Code**, qui est
   temporaire. À récupérer et ranger (voir `ANDROID.md`).
2. **Supabase gratuit** : aucune sauvegarde automatique, mise en pause après 7 jours d'inactivité. Faire des
   sauvegardes régulières (`RESTAURATION.md`).
3. **Dépôt GitHub public** : aucun secret n'y est présent, mais le code et la structure de la base sont visibles.
   Recommandé : le passer en privé.
4. Secrets Vercel « sensibles » illisibles après enregistrement : sans copie dans un gestionnaire de mots de passe,
   ils devront être régénérés en cas de reconstruction.

**Capacité** (audit du 17/12/2026) : limite actuelle d'environ **200 personnes connectées simultanément**
(Supabase Realtime, offre gratuite), 5 Go de trafic sortant et 2 millions de messages temps réel par mois,
500 Mo de base, 1 Go de fichiers. Aucune limite de familles ou de membres dans le code.

**Techniques**
- Abonnement Realtime `DELETE` sur `messages` sans filtre de famille (`src/components/chat/chat-room.tsx`) :
  coûteux à grande échelle.
- Rechargements périodiques (chat 30 s, courses 20 s, appels 30 s) et appels RPC `expire_stale_calls` / `gc_sweep`
  à chaque affichage de la page Appels.
- Statistiques du fondateur calculées par comptages complets à chaque affichage.
- 16 clés étrangères sans index et 1 index inutilisé (conseiller de performance Supabase, niveau INFO).
- Canal `chat:<familyId>` (« en train d'écrire ») non privé ; désactiver l'accès public Realtime le couperait.
- Tables et colonnes `rtk_*` héritées de RealtimeKit (abandonné), conservées.
- Numérotation des migrations du dépôt différente de l'historique de la base (contenu équivalent, voir `DATABASE.md`).
- Le README mentionnait d'anciennes limites de réunion (50 / 4) : corrigé (12 audio, 6 vidéo).
- `next dev` réécrit le bloc d'en-tête de `AGENTS.md` : normal.

**Non vérifié**
- Offre Vercel (Hobby ou Pro) : non exposée par l'API.
- Réglages e-mail de Supabase Auth (SMTP, confirmation d'e-mail) : non relus pour cette sauvegarde.
- APK 2.0 non testé sur un vrai téléphone (testé en compilation et signature uniquement).
- Tarif exact du relais TURN Cloudflare (deux pages Cloudflare se contredisent).

## Pistes d'évolution déjà identifiées

Passage à l'offre Supabase Pro (sauvegardes, pas de pause), Broadcast à la place de postgres_changes, suppression des
rechargements périodiques, index manquants, statistiques précalculées, pagination, file d'attente pour les
notifications, serveur SFU pour des réunions plus grandes, activation de FCM et de l'assistant, test de charge.
Aucune dépense ne doit être engagée sans l'accord explicite du propriétaire.
