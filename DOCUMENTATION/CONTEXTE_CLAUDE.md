# Contexte pour Claude Code : reprise du développement de Family Barry

> Coller ce fichier (ou demander à Claude de le lire) au début de toute nouvelle conversation.
> Mis à jour le 17/12/2026. Tenir ce fichier à jour à la fin de chaque chantier.

## Message de démarrage conseillé

```
Tu reprends le développement de Family Barry. Lis d'abord DOCUMENTATION/CONTEXTE_CLAUDE.md, puis
DOCUMENTATION/ETAT_DU_PROJET.md et AGENTS.md. Respecte toutes les règles listées. Réponds en français.
Ma demande : …
```

## Le projet en bref

- **Family Barry** : application familiale privée (PWA + application Android) : messages écrits/vocaux/photos,
  appels audio/vidéo à deux, réunions familiales, finances en francs guinéens (GNF), cotisations, tâches, courses,
  agenda, profil, assistant IA (inactif), espace fondateur de modération.
- Propriétaire et **fondateur** de la plateforme : compte `97b700de-12b4-4d78-b5a5-81137cb149d5`.
- Langue de l'interface et des échanges : **français**. Montants : **GNF**, entiers.
- Production : https://family-barry-kohl.vercel.app
- Dépôt : `barryamadoubobo439-cmyk/Family-Barry` (GitHub, **public**). Branche de travail **et** de production :
  `claude/bold-feynman-7vi71m` (branche par défaut ; chaque push déploie en production).
- Vercel : projet `prj_PDlHUpeBJ6E1S5irG6E1qNfUehGo`, équipe `team_xrqeSgMRLxCu8cXda6TjEKtr`, région `cdg1`.
- Supabase : projet `aarydttyaqyctwxrrsoj` (eu-west-1, Postgres 17, offre gratuite), organisation `eirnctlyzxnfosbzjduk`.

## Pile et pièges techniques

- **Next.js 16.5.1** (App Router, RSC, Server Actions, Turbopack) : API différentes de Next 14/15. Le middleware est
  `src/proxy.ts` (fonction `proxy`). Lire `node_modules/next/dist/docs/` avant d'écrire du code Next. Les types globaux
  `PageProps`, `LayoutProps`, `RouteContext` sont générés par `next build` / `next typegen`.
- React 19.3, Tailwind CSS 4.3 (`@tailwindcss/turbopack`), TypeScript 5, `@supabase/ssr` 0.12.
- Design system « Aurore » : composants `PageHeader`, `EmptyState`, `StatCard`, graphiques `Ring`, `AreaChart`,
  `BarChart`, `Donut` (`src/components/ui/`), `Icon` / `IconBadge` (`src/components/icons.tsx`), classes `chip`,
  `segmented`, `fb-night`, `bg-aurora` ; couleur principale `#6A3EF0` ; mode clair/sombre (`theme-toggle.tsx`).
- Sécurité dans la base : RLS partout, `private.my_family_id()`, fonctions `founder_*` (fondateur + session aal2 +
  journal `audit_log` en ajout seul). Voir `SECURITE.md`, `DATABASE.md`, `docs/FONDATEUR.md`.
- Réunions : WebRTC en maillage, `MEETING_LIMITS = { audio: 12, video: 6 }` (`src/lib/group-calls.ts`), signalisation
  par canal Realtime privé `meet:<id>`, relais TURN Cloudflare via `/api/ice`.
- Android : Capacitor 9 (`mobile/`), charge le site en ligne ; `cap sync` exige **Node 24** ; signature par
  `mobile/android/keystore.properties` + `mobile/android/release/family-barry.jks` (jamais dans Git).
- Contrôles avant push : `npm run build && npx tsc --noEmit && npm run lint`.
- Outils MCP utilisés jusqu'ici : Supabase (SQL, migrations, conseillers, docs), Vercel (déploiements, variables,
  journaux), Cloudflare, Gmail (lecture seule), Firecrawl. Playwright et Chromium sont disponibles dans le conteneur
  pour les tests réels (captures mobile/ordinateur, clair/sombre).

## Règles établies par le propriétaire (à respecter strictement)

1. **Ne supprimer aucune fonctionnalité existante** ; conserver tout ce qui est développé et testé.
2. **Ne pas modifier les données des familles**, ne supprimer **aucune donnée réelle** ni configuration sans
   autorisation explicite.
3. **Ne pas toucher aux rôles et privilèges du fondateur** ; ne jamais faire d'un compte de test le fondateur.
4. **Ne pas fragiliser la sécurité Supabase** ; ne pas modifier les politiques RLS sans raison démontrée ; ne jamais
   réduire la sécurité pour faciliter quoi que ce soit ; **aucune porte dérobée**.
5. **Aucun abonnement payant, aucune activation de facturation, aucun achat** sans autorisation explicite.
6. **Ne pas prétendre que cela fonctionne sans tests réels.** Tester en vrai (navigateurs Playwright, plusieurs
   comptes) avant de déclarer un résultat ; signaler ce qui n'a pas été testé.
7. **Ne pas donner de chiffres inventés** : citer la source ou dire « non vérifié ».
8. Comptes de test : adresses `@familybarry.test`, **supprimés après les tests** et signalés dans le compte rendu.
9. **Secrets** : jamais dans Git, la documentation ou une archive ; ne jamais afficher un secret ; ne jamais commiter
   `.env.local`, `keystore.properties`, `*.jks`, `google-services.json`.
10. Gmail : ne supprimer, ne modifier et n'envoyer **aucun** e-mail.
11. Quand un plan est demandé : **présenter le plan avant de modifier quoi que ce soit**.
12. « Ne modifie rien » = audit en lecture seule.
13. Pousser en production quand c'est vert (`git push origin claude/bold-feynman-7vi71m`), uniquement sur cette branche ;
    **pas de pull request** sans demande.
14. Messages de commit en français, terminés par :
    ```
    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
    Claude-Session: <lien de la session en cours>
    ```
    (utiliser la ligne d'attribution fournie par la session en cours si elle diffère) ; ne jamais mettre d'identifiant
    de modèle ailleurs dans le dépôt.
15. Ne pas demander au propriétaire de choisir les couleurs ou le logo : décider avec goût.
16. Compte rendu final : ce qui a été fait, testé, déployé, ce qui reste, en français clair.

## Historique des livraisons (commits)

| Commit | Contenu |
|---|---|
| `57388d8` → `f18b381` | Configuration Vercel, V1 (tâches, courses, agenda, messages), appels, vocaux, finances, notifications |
| `e4f9010` | Appels de groupe RealtimeKit (remplacés depuis) |
| `e10a470`, `e5c7eeb` | Bouton d'installation, clé Supabase robuste |
| `99e682b` | Assistant IA (inactif sans clé) |
| `dda4571`, `0b7a155` | Sonnerie fiable par Web Push, mises à jour de l'application |
| `49634bd`, `8a6931b`, `852ce2c` | Application Android native, sonnerie officielle (30 s) |
| `ce511c2` | Messagerie modernisée (vocaux, photos, temps réel) |
| `452b6ba` | Photos de profil, détail des opérations |
| `5414fca` | Réunions familiales en maillage WebRTC (sans jeton API) |
| `8f27bef` | Compte fondateur : super administration sécurisée |
| `7268bb2` | Récupération du compte indépendante du téléphone |
| `b3ecd6b` | Family Barry 2.0 : refonte visuelle complète |
| `a977da0` | Android 2.0 : icône et écran de démarrage (versionCode 2) |
| `daa9b41` | APK 2.0 publié dans Profil |
| `9539417` | Sauvegarde : DOCUMENTATION/, scripts de sauvegarde, `.env.example` complété |
| 526bc84 | Messagerie : saisie lisible en mode sombre, saisie plus fluide, envoi et téléchargement de fichiers |
| (ce commit) | Réunions : invitation en plein écran qui sonne, notification renvoyée pendant 45 s (Web Push), écran d'appel natif Android prêt pour les réunions (actif avec Firebase) |

## Décisions d'architecture à ne pas remettre en cause sans raison

- Abandon de Cloudflare RealtimeKit au profit du maillage WebRTC (gratuit, sans quota) ; tables `rtk_*` conservées.
- L'application Android charge le site (pas d'interface embarquée) pour que les mises à jour soient instantanées.
- Le serveur n'utilise pas la clé secrète Supabase (sauf ménage planifié) : il agit avec les droits de l'utilisateur.
- Un utilisateur = une famille. Le créateur est administrateur ; s'il part, le plus ancien membre le devient.
- Fondateur unique (`platform_founder`), pouvoirs uniquement via fonctions SQL avec double authentification.

## Où trouver quoi

| Besoin | Fichier |
|---|---|
| Architecture | `DOCUMENTATION/ARCHITECTURE.md` |
| Base de données | `DOCUMENTATION/DATABASE.md`, `supabase/migrations/` |
| Sécurité, rôles, secrets | `DOCUMENTATION/SECURITE.md`, `docs/FONDATEUR.md` |
| Services et variables | `DOCUMENTATION/SERVICES.md`, `.env.example` |
| Installation, déploiement | `DOCUMENTATION/INSTALLATION.md`, `DOCUMENTATION/DEPLOIEMENT.md`, `docs/DEPLOIEMENT_VERCEL.md` |
| Android | `DOCUMENTATION/ANDROID.md`, `mobile/README.md` |
| Sauvegarde / restauration | `DOCUMENTATION/RESTAURATION.md`, `scripts/sauvegarde/` |
| État, problèmes connus, capacité | `DOCUMENTATION/ETAT_DU_PROJET.md` |

## Si la nouvelle session part d'un conteneur neuf

- Le dépôt est cloné, mais **pas** `.env.local`, ni la clé Android. Demander au propriétaire de les fournir de
  manière sûre si nécessaire (jamais en clair dans un fichier versionné).
- `npm ci` à la racine ; `cd mobile && npm ci` pour Android ; SDK Android (plateforme 37) et JDK 21 nécessaires.
- Les outils MCP Supabase et Vercel doivent être connectés pour agir sur la base et les déploiements.
