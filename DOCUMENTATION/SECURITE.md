# Sécurité de Family Barry

## Authentification

- Supabase Auth, **email + mot de passe**. Pages : `/connexion`, `/mot-de-passe-oublie`, `/nouveau-mot-de-passe`,
  `/auth/confirm` (lien reçu par email).
- Session dans des cookies gérés par `@supabase/ssr`, rafraîchie à chaque navigation par `src/proxy.ts`.
- `src/proxy.ts` :
  - visiteur non connecté → redirigé vers `/connexion` (pages publiques : `/`, `/connexion`, `/auth/confirm`,
    `/mot-de-passe-oublie`) ;
  - `/api/*` non connecté → 401, **sauf** 4 routes protégées par leur propre secret ou jeton :
    `/api/group-calls/sweep` (`CRON_SECRET`), `/api/version` (public), `/api/native/decline` (jeton de refus
    de l'appel), `/api/security/alert` (`SECURITY_ALERT_SECRET`).
  - L'APK `/android/family-barry.apk` passe aussi par le proxy : téléchargement réservé aux membres connectés.
- **Double authentification (TOTP)** : obligatoire pour le fondateur, facultative pour les autres
  (Profil › Sécurité). Dès qu'un compte possède un appareil validé, `private.my_family_id()` ne renvoie rien sans
  session **aal2** : aucune donnée familiale n'est lisible avec le seul mot de passe. Page `/verification`.
- Récupération : codes de secours (bcrypt, usage unique), appareils multiples, délai de sécurité de 72 h,
  alertes, « Ce n'était pas moi ». Détails complets : `docs/FONDATEUR.md`.

## Rôles

| Rôle | Où | Pouvoirs |
|---|---|---|
| Membre | `profiles.role = 'member'` | Lit et écrit les données de sa famille ; finances en lecture seule |
| Administrateur de famille | `profiles.role = 'admin'` (le créateur ; s'il part, le plus ancien membre) | + finances, cotisations, renommer la famille, page Administration, saisie par l'assistant |
| Fondateur | `public.platform_founder` (une seule ligne) | Espace `/fondateur` : modération des comptes et familles, signalements, paramètres de la plateforme, journal. Toujours avec session aal2, chaque action journalisée |

Le compte fondateur actuel est `97b700de-12b4-4d78-b5a5-81137cb149d5`. Il ne peut être ni suspendu, ni supprimé, ni
voir son rôle ou sa famille modifiés par un autre compte (déclencheurs). **Ne jamais désigner un compte de test
comme fondateur.**

## Protection des données (RLS)

- RLS activé sur les 27 tables. Règle de base : `family_id = (select private.my_family_id())`.
- Suspension d'un compte ou d'une famille : `my_family_id()` renvoie `null` → tout accès est coupé sans rien supprimer.
- Le navigateur et le serveur Next.js utilisent la **clé publishable** (publique par conception) avec la session
  de l'utilisateur : ils n'ont jamais plus de droits que lui.
- La **clé secrète** Supabase (`SUPABASE_SECRET_KEY`, contourne RLS) est réservée au serveur, utilisée seulement
  par `/api/group-calls/sweep`. Elle n'est actuellement **pas configurée** sur Vercel (cette route répond 503).
- Fichiers : espaces Storage privés, chemins préfixés par l'identifiant de famille, lecture par liens signés.
- Temps réel : canaux d'appel et de réunion privés, autorisés par politiques sur `realtime.messages`.
- Journal `audit_log` en ajout seul (déclencheurs refusant UPDATE et TRUNCATE).

## En-têtes et réseau

- `vercel.json` : `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`.
- Appels WebRTC chiffrés de bout en bout (DTLS-SRTP), y compris à travers le relais TURN.
- Identifiants TURN temporaires délivrés par `/api/ice` aux seuls utilisateurs connectés.

## Assistant IA

Lecture avec les droits de l'utilisateur ; seuls les administrateurs peuvent préparer une opération ; rien n'est
enregistré sans « Confirmer » ; le serveur refuse montants ou prénoms non prononcés et dates futures. Plafond
mensuel par famille : `ASSISTANT_MONTHLY_LIMIT` (500 par défaut).

## Secrets : liste et règles

| Secret | Où il vit | Usage |
|---|---|---|
| `VAPID_PRIVATE_KEY` | Vercel (sensible) + `.env.local` local | Web Push |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_KEY_API_TOKEN` | Vercel (sensible) | Relais TURN |
| `SECURITY_ALERT_SECRET` | Vercel (sensible) + Vault Supabase `security_alert_secret` + `.env.local` | Alertes de sécurité |
| `SUPABASE_SECRET_KEY` | non configuré | Ménage planifié |
| `FIREBASE_SERVICE_ACCOUNT` | non configuré | Sonnerie Android (FCM) |
| `ANTHROPIC_API_KEY` | non configuré | Assistant IA |
| `CRON_SECRET` | non configuré | Ménage planifié |
| Keystore Android (`family-barry.jks` + mots de passe) | **uniquement dans le conteneur de développement** | Signature des APK |
| Mots de passe des comptes GitHub, Vercel, Supabase, Cloudflare, Firebase | chez vous | Accès aux services |

Règles :
- **Aucun secret dans Git.** `.gitignore` exclut `.env*` (sauf `.env.example`), `keystore.properties` et
  `release/`. Le dépôt GitHub est **public** : tout ce qui y est poussé est lisible par tous.
- `.env.example` ne contient que les noms et des valeurs publiques par conception (URL Supabase, clé publishable).
- Une sauvegarde de base contient des données privées : la chiffrer et ne jamais la pousser sur GitHub.

## Sauvegarder vos secrets de façon sûre

1. Utilisez un **gestionnaire de mots de passe** (Bitwarden, 1Password, KeePassXC). Créez un coffre « Family Barry ».
2. Rangez-y une fiche par secret (nom de la variable, valeur, date, service d'origine), plus les codes de secours
   et la double authentification de chaque compte (GitHub, Vercel, Supabase, Cloudflare, Firebase, Anthropic).
3. Joignez au coffre (pièces jointes chiffrées) : `family-barry.jks` et `keystore.properties`.
4. Faites une **seconde copie hors ligne** : clé USB chiffrée (VeraCrypt, BitLocker, FileVault) conservée ailleurs
   que l'ordinateur principal. Vérifiez-la une fois par trimestre.
5. Les valeurs déjà enregistrées sur Vercel en mode « sensible » **ne peuvent plus être relues** : si vous n'en
   avez pas copie, il faudra les **régénérer** (nouvelle clé TURN chez Cloudflare, nouvelle paire VAPID) en cas de
   reconstruction. Une nouvelle paire VAPID oblige chaque appareil à réactiver les notifications.
6. Activez la double authentification sur GitHub, Vercel, Supabase, Cloudflare, Google/Firebase.

## Points de vigilance connus

- Dépôt GitHub **public** : recommandé de le passer en privé (GitHub → Settings → General → Danger Zone →
  Change visibility). Aucune donnée secrète n'y a été trouvée (voir ETAT_DU_PROJET.md), mais le code et la structure
  de la base y sont visibles.
- Offre Supabase gratuite : pas de sauvegarde automatique, mise en pause après 7 jours d'inactivité.
- Le canal « en train d'écrire » `chat:<familyId>` n'est pas privé (il ne transporte aucun contenu de message).
