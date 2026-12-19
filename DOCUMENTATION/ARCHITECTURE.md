# Architecture de Family Barry

> État vérifié le 17/12/2026 sur le commit `daa9b41` (branche `claude/bold-feynman-7vi71m`, branche par défaut du dépôt).

## Vue d'ensemble

```
 Téléphone / ordinateur                         Vercel (région cdg1, Paris)
 ┌──────────────────────────┐   HTTPS           ┌───────────────────────────────┐
 │ Navigateur / PWA         │ ───────────────▶  │ Next.js 16.5.1 (App Router)   │
 │ Application Android      │                   │  - pages serveur (RSC)        │
 │  (Capacitor 9, WebView   │ ◀── pages ─────── │  - Server Actions             │
 │   du site en ligne)      │                   │  - routes /api/*              │
 └──────────┬───────────────┘                   │  - src/proxy.ts (session)     │
            │                                   └──────┬───────────┬────────────┘
            │ WebSocket Realtime, REST, Storage        │           │ Web Push (VAPID)
            ▼                                          ▼           │ FCM v1 (Android)
 ┌──────────────────────────────────────────────┐                 ▼
 │ Supabase (projet aarydttyaqyctwxrrsoj, eu-west-1)│      Navigateurs / Firebase
 │  - Auth (email + mot de passe, TOTP)          │
 │  - Postgres 17 + RLS (27 tables)              │      Cloudflare Realtime TURN
 │  - Realtime (postgres_changes, broadcast)     │      (relais WebRTC, /api/ice)
 │  - Storage (3 espaces privés)                 │
 │  - Vault + pg_net (alertes de sécurité)       │      Anthropic API (assistant,
 └──────────────────────────────────────────────┘       facultatif)
```

Les appels audio/vidéo passent **directement entre appareils** (WebRTC). Le serveur ne transporte que la
signalisation (canaux Realtime privés) et fournit des identifiants TURN temporaires.

## Pile technique

| Élément | Version / détail |
|---|---|
| Framework | Next.js **16.5.1** (App Router, Server Components, Server Actions, Turbopack). Attention : cette version diffère de Next.js 14/15 ; `middleware.ts` s'appelle **`src/proxy.ts`**. Voir `AGENTS.md` et `node_modules/next/dist/docs/`. |
| UI | React 19.3.1, Tailwind CSS 4.3.3 (plugin `@tailwindcss/turbopack`), design system « Aurore » maison |
| Langage | TypeScript 5 |
| Données | `@supabase/ssr` 0.12, `@supabase/supabase-js` 2.120 |
| Notifications | `web-push` 4 (VAPID) ; Firebase Cloud Messaging HTTP v1 signé à la main (`src/lib/fcm.ts`) |
| Assistant | `@anthropic-ai/sdk` 1.21 (modèle défini dans `src/lib/assistant/engine.ts`) |
| Android | Capacitor 9.2, Java, Firebase Messaging (BoM 35.3), minSdk 26, compile/target 37 |
| Hébergement | Vercel, région `cdg1`, en-têtes de sécurité dans `vercel.json` |

## Arborescence

```
src/
  proxy.ts                 Middleware Next 16 : rafraîchit la session Supabase, protège les pages,
                           401 pour /api/* non connecté (sauf routes protégées par leur propre secret)
  app/
    page.tsx               Accueil public
    connexion/ auth/confirm/ mot-de-passe-oublie/ nouveau-mot-de-passe/
    verification/          Saisie du code TOTP (session aal2)
    bienvenue/             Créer ou rejoindre une famille
    suspendu/              Compte ou famille suspendu
    transfert-fondateur/   Acceptation d'un transfert du statut de fondateur
    (app)/                 Pages membres : accueil, messages, appels (+ appels/groupe/[id]), finances
                           (+ operations/[id], cotisations/[id]), taches, courses, agenda, famille, profil,
                           securite, administration, assistant, plus
    fondateur/             Espace fondateur (404 pour tout autre compte) : tableau de bord, utilisateurs,
                           familles, signalements, journal, paramètres, sécurité
    api/
      ice/                 Identifiants TURN Cloudflare temporaires
      calls/[id]/decline   Refus d'un appel
      native/decline       Refus depuis l'écran d'appel Android (jeton de refus de l'appel)
      group-calls/[id]/[action]  Réunions : jeton, signe de vie, départ, fin
      group-calls/sweep    Ménage planifié (CRON_SECRET)
      push/subscription    Abonnement Web Push
      security/alert       Alertes de sécurité envoyées par la base (SECURITY_ALERT_SECRET)
      assistant/           Assistant IA
      avatar/[id]          Photo de profil (lien signé)
      version/             Version en ligne (détection des mises à jour)
    manifest.ts            Manifeste PWA
  components/              Interface (calls/, group-calls/, chat/, security/, founder/, assistant/, ui/)
  lib/                     Accès aux données et logique serveur
    supabase/              client.ts (navigateur), server.ts (serveur), admin.ts (clé secrète), env.ts
    data.ts family-actions.ts finance.ts money.ts time.ts stats.ts
    push.ts push-actions.ts fcm.ts native.ts ringtone.ts
    group-calls.ts         MEETING_LIMITS = { audio: 12, video: 6 }
    founder.ts security.ts security-actions.ts health.ts
    assistant/             engine.ts, numbers.ts, types.ts
public/
  sw.js                    Service worker (notifications, jamais mis en cache)
  icons/ sounds/           Icônes PWA, sonnerie MP3
  android/family-barry.apk APK publié (proposé dans Profil sur Android)
supabase/migrations/       15 fichiers SQL : schéma complet, RLS, fonctions, déclencheurs
mobile/                    Application Android Capacitor (voir ANDROID.md)
scripts/sonnerie.mjs       Génération de la sonnerie
scripts/sauvegarde/        Scripts de sauvegarde (base, fichiers, archive)
ressources/sonnerie/       Fichier source de la sonnerie
docs/                      Guides historiques (Vercel, fondateur)
DOCUMENTATION/             Cette documentation
```

## Principes de conception

1. **La sécurité est dans la base.** Toutes les tables ont RLS activé. L'appartenance à une famille est
   calculée par `private.my_family_id()`, qui renvoie `null` pour un compte suspendu, une famille suspendue
   ou une session sans double authentification quand le compte en a une. Les pouvoirs du fondateur passent
   uniquement par des fonctions `public.founder_*` (`security definer`) qui vérifient fondateur + session aal2
   et écrivent dans un journal en ajout seul.
2. **Le serveur Next.js agit avec les droits de l'utilisateur connecté** (clé publishable + cookie de session).
   La clé secrète Supabase (`SUPABASE_SECRET_KEY`) n'est utilisée que par la route de ménage planifié.
3. **Temps réel** :
   - `postgres_changes` sur `messages`, `calls`, `group_calls`, `group_call_invites` (publication `supabase_realtime`) ;
   - canaux privés `broadcast` : `call:<id>` (appel à deux) et `meet:<id>` (réunion, avec présence),
     autorisés par les politiques sur `realtime.messages` ;
   - canal `chat:<familyId>` (indicateur « en train d'écrire ») : canal **non privé** (broadcast simple, sans
     données stockées). Désactiver « Allow public access » dans Supabase Realtime couperait cet indicateur ;
   - abonnements par utilisateur : `calls:<userId>` (appels entrants) et `group-invites:<userId>`.
4. **Appels** : WebRTC pair à pair ; réunions en maillage (chaque participant relié aux autres), limitées à
   6 en vidéo et 12 en audio ; relais TURN Cloudflare via `/api/ice`.
5. **Sonnerie** : Web Push (service worker) pour le navigateur et la PWA ; FCM pour l'application Android
   native (écran d'appel plein écran, sonnerie continue).
6. **L'application Android charge le site en ligne** (`server.url` de Capacitor) : une mise à jour du site
   s'applique sans nouvel APK. Un nouvel APK n'est nécessaire que si le code Java/Android change.
7. **Mises à jour** : `/api/version` comparé à `NEXT_PUBLIC_APP_VERSION` (calculé dans `next.config.ts`)
   affiche « Nouvelle version disponible ».
8. Langue : français. Monnaie : franc guinéen (GNF, montants entiers en `bigint`). Heures affichées dans le
   fuseau de chaque appareil.

## Flux principaux

- **Inscription** → `auth.users` → déclencheur `on_auth_user_created` → `private.handle_new_user` crée le profil
  → page `bienvenue` : `create_family` (génère un code à 8 caractères) ou `join_family(code)`.
- **Message** → insertion `messages` (RLS) → Realtime vers les membres connectés → médias dans Storage
  (`voice-messages`, `message-photos`, `message-files`), lus par liens signés.
- **Appel à deux** → insertion `calls` → notification Web Push et FCM aux appareils de l'appelé
  (`push_targets`, `native_targets`) → canal `call:<id>` pour l'offre/réponse WebRTC.
- **Réunion** → `gc_create` / `gc_invite` / `gc_heartbeat` / `gc_end_call` ; `gc_sweep` ferme les présences
  sans signe de vie (75 s).
- **Alerte de sécurité** → déclencheur sur `auth.mfa_factors` → `private.security_alert` → `pg_net` appelle
  `/api/security/alert` avec le secret du coffre → Web Push aux appareils du compte.
