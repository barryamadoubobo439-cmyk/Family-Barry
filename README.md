# Family Barry

L'espace privé de la famille : **tâches**, **liste de courses**, **agenda** et **messages**, partagés entre tous les membres.

- Application web responsive (ordinateur et téléphone), installable sur l'écran d'accueil.
- Chaque famille ne voit que ses propres données (Row Level Security de Supabase).
- Interface en français, heures affichées dans le fuseau horaire de chaque appareil.

## Fonctionnalités

| Page | Ce qu'on peut faire |
|---|---|
| Accueil | Résumé : tâches à faire, articles à acheter, prochains événements, derniers messages |
| Tâches | Ajouter, attribuer à un membre, échéance (retards signalés en rouge), cocher, filtrer, supprimer |
| Courses | Ajouter avec quantité, cocher « acheté », vider le panier ; la liste se met à jour toute seule |
| Agenda | Événements avec date, heure, lieu et détails, groupés par jour ; vue des événements passés |
| Messages | Fil de discussion familial, mis à jour automatiquement ; chacun peut supprimer ses messages |
| Famille | Membres, code d'invitation, renommer la famille (admin), quitter la famille |
| Profil | Modifier son prénom, se déconnecter |

**Inviter un proche** : il crée son compte, puis saisit le code à 8 caractères affiché sur la page *Famille*.
Le créateur de la famille en est l'administrateur ; s'il part, le plus ancien membre le devient.

## Technique

- [Next.js 16](https://nextjs.org) (App Router, Server Components, Server Actions), TypeScript, Tailwind CSS 4
- [Supabase](https://supabase.com) : authentification email + mot de passe et base PostgreSQL
- Hébergement : [Vercel](https://vercel.com)

```
src/
  app/
    page.tsx              page d'accueil publique
    connexion/            connexion et inscription
    auth/confirm/         lien de confirmation reçu par email
    bienvenue/            créer ou rejoindre une famille
    (app)/                pages réservées aux membres (accueil, taches, courses, agenda, messages, famille, profil)
  components/             composants d'interface
  lib/                    accès aux données, Supabase, dates et fuseaux horaires
  proxy.ts                rafraîchit la session et protège les pages privées
supabase/migrations/      schéma de la base et règles de sécurité
```

## Développement local

```bash
cp .env.example .env.local   # contient déjà l'URL et la clé publique du projet Supabase
npm install
npm run dev                  # http://localhost:3000
npm run build && npm run lint
```

La base de données est décrite dans `supabase/migrations/`. Elle est déjà appliquée au projet Supabase.

## Déploiement

Voir [docs/DEPLOIEMENT_VERCEL.md](docs/DEPLOIEMENT_VERCEL.md).
