# Déploiement de Family Barry sur Vercel

## 1. Autoriser Vercel à lire le dépôt

GitHub → Settings → Applications → Installed GitHub Apps → **Vercel** → Configure →
*Repository access* : ajouter **Family-Barry**.

## 2. Importer le projet

vercel.com → **Add New… → Project** → choisir **Family-Barry** → *Import*.
Le framework (Next.js) est détecté automatiquement ; ne changez pas les commandes de build.

## 3. Variables d'environnement (avant le premier déploiement)

Dans l'écran d'import (*Environment Variables*), ou ensuite dans Project → Settings → Environment Variables,
pour Production, Preview et Development :

| Nom | Valeur |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://aarydttyaqyctwxrrsoj.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_e_-GiZ9mYLZ8ls8PwydqOQ_cTUndN4r` |

Ces deux valeurs sont publiques par conception.

Ajoutez aussi les variables des appels et des notifications (voir les sections 7 et 8 ci-dessous) :
`CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_KEY_API_TOKEN`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`SUPABASE_SECRET_KEY`. Elles sont **secrètes** (sauf la clé VAPID publique) : ne les publiez jamais.

Cliquez sur **Deploy**. Notez l'adresse obtenue, par exemple `https://family-barry.vercel.app`.

## 4. Indiquer cette adresse à Supabase

Supabase → projet → **Authentication → URL Configuration** :

- **Site URL** : l'adresse Vercel (ex. `https://family-barry.vercel.app`)
- **Redirect URLs** : ajouter `https://family-barry.vercel.app/**` et, pour les aperçus,
  `https://*-<votre-compte-vercel>.vercel.app/**`

Sans cela, le lien de l'email de confirmation renvoie vers `localhost`.

## 5. Emails de confirmation : à régler avant d'inviter la famille

Supabase exige qu'un nouvel inscrit confirme son email. Or le service d'email intégré de Supabase
**n'envoie qu'aux membres de votre équipe Supabase** et seulement quelques emails par heure :
vos proches ne recevraient pas le lien. Deux solutions :

- **Recommandé** : brancher un service d'email (Resend, Brevo, etc.) dans
  Supabase → Authentication → Emails → **SMTP Settings**.
- **Plus simple** : désactiver la confirmation dans Supabase → Authentication → Sign In / Providers →
  Email → **Confirm email** (désactivé). L'inscription ouvre alors directement la session ;
  l'application gère déjà ce cas.

## 6. Mises à jour

Chaque `git push` déclenche un déploiement : la branche de production (Project → Settings → Git)
est mise en ligne, les autres branches obtiennent une adresse d'aperçu.

## 7. Appels : relais Cloudflare TURN

Le relais permet aux appels de passer sur les réseaux mobiles qui bloquent la connexion directe.
Gratuit jusqu'à 1 000 Go par mois (environ 1 000 heures d'appel vidéo relayées), puis 0,05 $ par Go.

1. Créez un compte gratuit sur [dash.cloudflare.com](https://dash.cloudflare.com).
2. Menu **Realtime → TURN Server** → créez une clé TURN (nom : `family-barry`).
3. Copiez immédiatement les deux valeurs affichées (le secret n'est montré qu'une fois) :
   - l'identifiant de la clé → variable Vercel `CLOUDFLARE_TURN_KEY_ID`
   - le secret (*API token*) → variable Vercel `CLOUDFLARE_TURN_KEY_API_TOKEN`
4. Redéployez (Deployments → ⋯ → Redeploy).

Sans ces variables, l'application reste fonctionnelle mais certains appels peuvent ne pas se connecter.

## 8. Notifications push (appels et messages, application fermée)

1. **Clés VAPID** : `NEXT_PUBLIC_VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` (fournies lors du développement ;
   pour en générer de nouvelles : `npx web-push generate-vapid-keys`). Changer de clés oblige chaque appareil
   à réactiver les notifications.
2. **Clé secrète Supabase** : Supabase → Project Settings → **API Keys** → *Secret keys* → copiez la clé
   (`sb_secret_…`) dans la variable Vercel `SUPABASE_SECRET_KEY`. Elle sert uniquement, côté serveur,
   à retrouver les téléphones à prévenir.
3. Chaque membre active les notifications depuis **Appels**, **Accueil** ou **Mon profil**.
   Sur **iPhone** (iOS 16.4 ou plus) : ouvrez le site dans Safari → Partager → **Sur l'écran d'accueil**,
   ouvrez l'application depuis cette icône, puis activez les notifications.

## 9. Recommandé : canaux temps réel privés uniquement

Supabase → **Realtime → Settings** → désactivez **Allow public access**. L'application n'utilise que des
canaux privés ; ce réglage interdit en plus tout canal public.

## 10. Réunions familiales (appels de groupe)

Les réunions n'ont besoin d'**aucun compte payant ni d'aucun jeton API** : chaque participant est relié
directement aux autres (WebRTC « maillage »), la signalisation passe par un canal Supabase Realtime privé
(`meet:<id>`, réservé à la famille et à la réunion en cours).

- Limites : **6 personnes en vidéo**, **12 en audio** (au-delà, la connexion montante d'un téléphone sature).
- Le débit vidéo envoyé s'adapte au nombre de participants (900 kb/s à deux, 300 kb/s à six).
- **Fortement recommandé** : le relais TURN Cloudflare (section 7, gratuit jusqu'à 1 000 Go/mois). Sans lui,
  certaines connexions 4G ou de box n'arrivent pas à se relier directement ; avec lui, ça passe toujours.
- Ménage : les présences sans signe de vie depuis 75 s sont fermées automatiquement (à chaque activité des
  membres). Une personne dont le téléphone s'est mis en veille est réinscrite à son retour.
- Ménage planifié facultatif : `CRON_SECRET` + tâche pg_cron appelant `/api/group-calls/sweep` :

   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;
   select cron.schedule('family-barry-group-calls-sweep', '* * * * *', $$
     select net.http_post(
       url := 'https://VOTRE-SITE.vercel.app/api/group-calls/sweep',
       headers := jsonb_build_object('Authorization', 'Bearer VOTRE_CRON_SECRET')
     );
   $$);
   ```

## 11. Assistant IA Family Barry (Claude Haiku 5.5)

L'assistant reste invisible tant que la clé n'est pas configurée. Pour l'activer :

1. Créer un compte sur https://console.anthropic.com.
2. *Billing* : acheter un crédit **prépayé** (5 $ suffisent pour commencer) et **désactiver la recharge
   automatique** : la consommation ne pourra jamais dépasser le crédit acheté.
3. *Settings → Limits* : fixer une limite de dépense mensuelle (par exemple 5 $).
4. *API Keys* : créer une clé, puis dans Vercel ajouter la variable secrète `ANTHROPIC_API_KEY`
   (Production), et redéployer.
5. Facultatif : `ASSISTANT_MONTHLY_LIMIT` (500 demandes par famille et par mois par défaut).

Coût indicatif : une demande coûte environ 0,0005 à 0,002 $ ; 500 demandes ≈ 0,25 à 1 $ par mois.
Le suivi (demandes, jetons, coût estimé) est sur la page **Administration**.

Sécurité : l'assistant lit les données avec les droits de la personne connectée (règles RLS de Supabase) ;
seuls les administrateurs peuvent préparer une opération, et chaque enregistrement ou suppression exige
un appui sur « Confirmer ». Le serveur refuse tout montant ou prénom qui n'a pas été dit par l'utilisateur,
et toute date dans le futur. Les conversations ne sont pas conservées, seul un journal des demandes l'est.

## Domaine personnalisé (optionnel)

Project → Settings → Domains → ajouter le domaine, puis créer chez le registraire l'enregistrement DNS
indiqué par Vercel. Pensez à mettre à jour la *Site URL* dans Supabase (étape 4).
