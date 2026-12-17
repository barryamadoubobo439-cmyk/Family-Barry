# Installation depuis zéro (poste de développement)

## Prérequis

| Outil | Version | Pour |
|---|---|---|
| Git | récent | récupérer le code |
| Node.js | 22 ou plus pour le site ; **24 ou plus** pour la CLI Capacitor (Android) | site Next.js et Capacitor |
| JDK | 21 | Android (facultatif) |
| SDK Android | plateforme 37, build-tools 37 | Android (facultatif) |
| PostgreSQL client | 17 ou plus (ou Docker + Supabase CLI) | sauvegardes de la base (facultatif) |

## 1. Récupérer le code

```bash
git clone https://github.com/barryamadoubobo439-cmyk/Family-Barry.git
cd Family-Barry
git checkout claude/bold-feynman-7vi71m      # branche de production (et branche par défaut)
```

ou, à partir de l'archive : `tar -xzf family-barry-code-AAAAMMJJ-<commit>.tar.gz && cd family-barry-code-*`
(une archive ne contient pas l'historique Git ; pour publier, partez du dépôt GitHub).

## 2. Variables d'environnement

```bash
cp .env.example .env.local
```

Compléter `.env.local` avec les valeurs rangées dans votre gestionnaire de mots de passe (voir `SERVICES.md`).
Minimum pour démarrer : `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (déjà remplies dans
`.env.example`, valeurs publiques). Le développement local utilise alors **la base de production** : prudence,
toute action réelle (message, finances…) y est enregistrée.

## 3. Installer et lancer

```bash
npm ci                 # installe exactement les versions de package-lock.json
npm run dev            # http://localhost:3000
```

## 4. Contrôles avant tout envoi

```bash
npm run build          # compilation de production (génère aussi les types des routes)
npx tsc --noEmit       # types
npm run lint           # ESLint
```

Sur un clone vierge, `npx tsc --noEmit` lancé **avant** toute compilation échoue (`Cannot find name 'PageProps'`) :
Next.js 16 génère ces types globaux pendant `next build`, `next dev` ou `npx next typegen`. Ce n'est pas une erreur
du code. Ces commandes ont été exécutées avec succès sur un clone vierge le 17/12/2026.

## 5. Next.js 16 : à savoir

Cette version diffère des versions connues : le middleware est `src/proxy.ts` (fonction `proxy`), Tailwind 4 passe
par `@tailwindcss/turbopack`. Avant d'écrire du code Next, lire `AGENTS.md` et la documentation embarquée dans
`node_modules/next/dist/docs/`. `next dev` peut réécrire `AGENTS.md` : c'est normal.

## 6. Android (facultatif)

Voir `ANDROID.md`. En bref : `cd mobile && npm ci && npx cap sync android && cd android && ./gradlew assembleDebug`.
Pour un APK de mise à jour, il faut **la clé de signature d'origine**.

## 7. Base de données

Rien à installer pour développer : le projet utilise le Supabase en ligne. Pour une base neuve (autre projet
Supabase), voir `RESTAURATION.md`.
