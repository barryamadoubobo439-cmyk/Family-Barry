# Family Barry

L'espace privé de la famille : **appels audio et vidéo**, **messages écrits et vocaux**, **finances familiales**,
**tâches**, **liste de courses** et **agenda**, partagés entre tous les membres.

- Application web responsive (ordinateur et téléphone), installable sur l'écran d'accueil.
- Chaque famille ne voit que ses propres données (Row Level Security de Supabase).
- Interface en français, heures affichées dans le fuseau horaire de chaque appareil.

## Documentation complète

Le dossier [`DOCUMENTATION/`](DOCUMENTATION/) décrit tout le projet : architecture, installation, déploiement,
base de données, sécurité, Android, services, sauvegarde/restauration, état du projet et
[contexte de reprise pour Claude Code](DOCUMENTATION/CONTEXTE_CLAUDE.md).

## Fonctionnalités

| Page | Ce qu'on peut faire |
|---|---|
| Accueil | Résumé : solde, tâches à faire, articles à acheter, prochains événements, derniers messages |
| Appels | Appel audio ou vidéo à un membre : sonnerie, décrocher/refuser, micro, caméra, retourner la caméra, historique. **Réunions familiales** : audio jusqu'à 12 personnes, vidéo jusqu'à 6, invitation qui sonne chez chacun, rejoindre un appel en cours |
| Administration | (administrateurs) Réunions du mois, minutes, état du relais TURN et vérifications de configuration |
| Assistant IA | Bouton 🎤 **Assistant** sur toutes les pages : on parle en français (ou on écrit). Tous les membres posent leurs questions sur les finances (qui n'a pas payé, total des dépenses du mois, solde…). Les administrateurs dictent recettes, dépenses et paiements de cotisation : l'assistant prépare un récapitulatif modifiable, **rien n'est enregistré sans « Confirmer »**. Claude Haiku 5.5, désactivé tant que `ANTHROPIC_API_KEY` est absente |
| Messages | Fil familial : messages écrits **et vocaux** (jusqu'à 5 min), mis à jour automatiquement |
| Finances | Solde, recettes, dépenses, historique filtrable par type et par mois ; cotisations avec suivi par membre (payé / partiel / à payer). Montants en francs guinéens (GNF). Saisie réservée aux administrateurs, consultation pour tous |
| Tâches | Ajouter, attribuer à un membre, échéance (retards signalés en rouge), cocher, filtrer, supprimer |
| Courses | Ajouter avec quantité, cocher « acheté », vider le panier ; la liste se met à jour toute seule |
| Agenda | Événements avec date, heure, lieu et détails, groupés par jour ; vue des événements passés |
| Famille | Membres, code d'invitation, renommer la famille (admin), quitter la famille |
| Profil | Modifier son prénom, se déconnecter |

Sur téléphone, la barre du bas donne accès à Accueil, Messages, Appels, Finances ; Tâches, Courses, Agenda,
Famille et Profil sont sous « Plus ».

**Inviter un proche** : il crée son compte, puis saisit le code à 8 caractères affiché sur la page *Famille*.
Le créateur de la famille en est l'administrateur ; s'il part, le plus ancien membre le devient.

## Technique

- [Next.js 16](https://nextjs.org) (App Router, Server Components, Server Actions), TypeScript, Tailwind CSS 4
- [Supabase](https://supabase.com) : authentification email + mot de passe et base PostgreSQL
- Hébergement : [Vercel](https://vercel.com)
- Appels : WebRTC d'appareil à appareil (chiffré de bout en bout), signalisation par Supabase Realtime
  (canaux privés réservés aux deux participants), relais [Cloudflare TURN](https://developers.cloudflare.com/realtime/turn/)
  pour les réseaux qui bloquent la connexion directe, pour les appels à deux (gratuits, hors quota).
- Réunions familiales (appels de groupe) : WebRTC en maillage (chaque participant relié aux autres),
  signalisation et présence par un canal Supabase Realtime privé `meet:<id>` ; 6 personnes en vidéo,
  12 en audio, débit adapté au nombre de participants, relais TURN Cloudflare partagé avec les appels à deux.
  Gratuit, sans jeton API ni quota de minutes.
- Messages vocaux : enregistrés dans le navigateur, stockés dans un espace Supabase Storage privé par famille,
  écoutés via des liens temporaires (1 h).
- Notifications : Web Push (service worker `public/sw.js`, clés VAPID).

```
src/
  app/
    page.tsx              page d'accueil publique
    connexion/            connexion et inscription
    auth/confirm/         lien de confirmation reçu par email
    bienvenue/            créer ou rejoindre une famille
    (app)/                pages réservées aux membres (accueil, appels, messages, finances, taches, courses, agenda, famille, profil, plus)
    api/ice/              identifiants TURN temporaires (utilisateurs connectés uniquement)
    api/group-calls/      appels de groupe : jeton, signe de vie, départ, fin, ménage planifié
  components/             composants d'interface
    calls/                appels à deux (sonnerie, WebRTC, écran d'appel)
    group-calls/          réunions familiales (moteur WebRTC, salle, invitations, lancement)
  lib/                    accès aux données, Supabase, dates et fuseaux horaires
  proxy.ts                rafraîchit la session et protège les pages privées
supabase/migrations/      schéma de la base et règles de sécurité
```

## Développement local

```bash
cp .env.example .env.local   # puis compléter les clés (voir docs/DEPLOIEMENT_VERCEL.md)
npm install
npm run dev                  # http://localhost:3000
npm run build && npm run lint
```

La base de données est décrite dans `supabase/migrations/`. Elle est déjà appliquée au projet Supabase.

## Déploiement

Voir [docs/DEPLOIEMENT_VERCEL.md](docs/DEPLOIEMENT_VERCEL.md).
