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

Ces deux valeurs sont publiques par conception. N'ajoutez **jamais** la clé *secret* / *service_role*.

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

## Domaine personnalisé (optionnel)

Project → Settings → Domains → ajouter le domaine, puis créer chez le registraire l'enregistrement DNS
indiqué par Vercel. Pensez à mettre à jour la *Site URL* dans Supabase (étape 4).
