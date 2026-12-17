# Services externes et configuration

> État relevé le 17/12/2026. Les noms de variables proviennent du code (`process.env.*`) et de Vercel (noms uniquement,
> aucune valeur secrète n'a été lue).

## Récapitulatif

| Service | Rôle | Compte / identifiant | Offre | État |
|---|---|---|---|---|
| GitHub | Code source | dépôt `barryamadoubobo439-cmyk/Family-Barry`, branche par défaut `claude/bold-feynman-7vi71m` | gratuite | **Dépôt public** |
| Vercel | Hébergement Next.js | projet `prj_PDlHUpeBJ6E1S5irG6E1qNfUehGo`, équipe personnelle « Amadou Bobo » `team_xrqeSgMRLxCu8cXda6TjEKtr`, région `cdg1` | non confirmée par l'API (probablement Hobby) | En ligne : https://family-barry-kohl.vercel.app |
| Supabase | Auth, base, temps réel, fichiers | projet `aarydttyaqyctwxrrsoj`, organisation `eirnctlyzxnfosbzjduk` | **gratuite** | Actif |
| Cloudflare Realtime TURN | Relais des appels | clé TURN « Family Barry » | gratuite jusqu'à 1 000 Go/mois (selon la page tarifs) | Configuré |
| Web Push (VAPID) | Notifications navigateur / PWA | paire de clés VAPID | — | Configuré |
| Firebase Cloud Messaging | Sonnerie Android native | — | gratuit | **Non configuré** |
| Anthropic | Assistant IA | — | prépayé | **Non configuré** (assistant masqué) |

## Variables d'environnement

Modèle complet : `.env.example` (noms et explications, sans secret).

| Variable | Secret | Sur Vercel (Production) | Rôle |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | non | oui | URL Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | non (publique par conception) | oui | Clé publique Supabase |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | non | oui (toutes cibles) | Web Push |
| `VAPID_PRIVATE_KEY` | **oui** | oui (sensible) | Web Push |
| `VAPID_SUBJECT` | non | non (défaut : URL du site) | Web Push |
| `CLOUDFLARE_TURN_KEY_ID` | **oui** | oui (sensible) | TURN |
| `CLOUDFLARE_TURN_KEY_API_TOKEN` | **oui** | oui (sensible) | TURN |
| `SECURITY_ALERT_SECRET` | **oui** | oui (sensible) | Alertes de sécurité (= Vault `security_alert_secret`) |
| `SUPABASE_SECRET_KEY` | **oui** | **non** | Ménage planifié des réunions |
| `CRON_SECRET` | **oui** | **non** | Ménage planifié des réunions |
| `FIREBASE_SERVICE_ACCOUNT` | **oui** | **non** | Sonnerie Android (FCM) |
| `ANTHROPIC_API_KEY` | **oui** | **non** | Assistant IA |
| `ASSISTANT_MONTHLY_LIMIT` | non | non (défaut 500) | Plafond assistant |
| `FCM_TEST_OAUTH_URL`, `FCM_TEST_API_URL` | non | non | Tests automatiques uniquement |
| `VERCEL_*`, `NEXT_PUBLIC_APP_*`, `NEXT_PUBLIC_ANDROID_APK` | — | automatiques | Version et APK |

Le fichier local `.env.local` (non versionné) contient actuellement : URL et clé publishable Supabase, paire VAPID,
`SECURITY_ALERT_SECRET`.

## Supabase

- Tableau de bord : https://supabase.com/dashboard/project/aarydttyaqyctwxrrsoj
- Détails de la base : `DATABASE.md`.
- Réglages manuels importants : Authentication → URL Configuration (Site URL et Redirect URLs vers le site
  Vercel), Providers → Email, MFA (TOTP), Vault (`security_alert_secret`), Realtime.
- E-mails d'authentification : le serveur d'e-mails intégré de Supabase n'envoie qu'aux membres de l'équipe Supabase
  et avec un faible plafond horaire. Pour la production, brancher un SMTP (Resend, Brevo…) ou garder la confirmation
  d'email désactivée (voir `docs/DEPLOIEMENT_VERCEL.md` §5). Vérifier l'état actuel dans le tableau de bord.
- Quotas de l'offre gratuite (page tarifs Supabase, 17/12/2026) : 50 000 utilisateurs actifs par mois, 500 Mo de base,
  1 Go de fichiers, 5 Go de trafic sortant, 200 connexions temps réel simultanées, 2 millions de messages temps réel
  par mois, pause après 1 semaine d'inactivité, aucune sauvegarde automatique.

## Vercel

- Déploiement automatique à chaque `git push` sur `claude/bold-feynman-7vi71m` (branche de production).
- `vercel.json` : région `cdg1`, `cleanUrls`, en-têtes de sécurité.
- `next.config.ts` : version de l'application, APK Android (type MIME, pas de cache), service worker sans cache.
- Procédure : `DEPLOIEMENT.md` et `docs/DEPLOIEMENT_VERCEL.md`.

## GitHub

- Dépôt : https://github.com/barryamadoubobo439-cmyk/Family-Barry — **public**.
- L'intégration Vercel lit ce dépôt ; ne pas le renommer sans reconnecter Vercel.
- Recommandé : passer le dépôt en **privé** et activer la double authentification du compte GitHub.

## Cloudflare Realtime TURN

- Tableau de bord Cloudflare → Realtime → TURN Server → clé « Family Barry ».
- `/api/ice` (`src/app/api/ice/route.ts`) demande à Cloudflare des identifiants temporaires pour l'utilisateur
  connecté, à partir de `CLOUDFLARE_TURN_KEY_ID` et `CLOUDFLARE_TURN_KEY_API_TOKEN`.
- La page Administration affiche l'état du relais.
- Le secret de la clé n'est affiché qu'une fois par Cloudflare : sans copie, en créer une nouvelle.

## Notifications

- **Web Push** : `public/sw.js`, `src/lib/push.ts`, abonnement par `/api/push/subscription`, appareils stockés dans
  `push_subscriptions`. Fonctionne sur Android (Chrome), ordinateur, iPhone (iOS 16.4+, application ajoutée à
  l'écran d'accueil). Clés VAPID : `npx web-push generate-vapid-keys`.
- **FCM (Android natif)** : `src/lib/fcm.ts` (API HTTP v1, jeton OAuth signé avec le compte de service), jetons dans
  `native_push_tokens`. Non configuré : voir `ANDROID.md`.

## PWA et installation

- Manifeste : `src/app/manifest.ts` (nom « Family Barry », `start_url` `/accueil`, `display: standalone`,
  couleur `#6a3ef0`, icônes `public/icons/`).
- Service worker : `public/sw.js` (notifications et clic), jamais mis en cache.
- Bouton d'installation : `src/components/install-app.tsx` ; carte Android : `src/components/android-app-card.tsx`.
- Détection des mises à jour : `src/components/app-update.tsx` + `/api/version`.

## Anthropic (assistant IA)

- `src/lib/assistant/engine.ts`, route `/api/assistant`, journal `assistant_events`.
- Activer : `ANTHROPIC_API_KEY` sur Vercel (crédit prépayé, recharge automatique désactivée), redéployer.

## Ménage planifié des réunions (facultatif)

`/api/group-calls/sweep` nécessite `CRON_SECRET` et `SUPABASE_SECRET_KEY`. pg_cron n'est pas installé. Sans ce ménage,
les présences inactives sont tout de même fermées lors de l'activité des membres (`gc_sweep` appelé par la page Appels).
