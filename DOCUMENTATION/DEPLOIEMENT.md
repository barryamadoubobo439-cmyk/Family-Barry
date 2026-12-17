# Déploiement

Guide historique détaillé (premier déploiement, e-mails, TURN, VAPID, assistant) : `docs/DEPLOIEMENT_VERCEL.md`.

## Circuit actuel

```
git push origin claude/bold-feynman-7vi71m  ──▶  Vercel (projet family-barry, région cdg1)  ──▶  https://family-barry-kohl.vercel.app
```

- La branche `claude/bold-feynman-7vi71m` est la **branche de production** et la branche par défaut du dépôt.
  Chaque push y déclenche un déploiement de production automatique.
- Les autres branches obtiennent une adresse d'aperçu (attention : elles utilisent la même base Supabase).
- L'application Android charge le site en ligne : elle reçoit la mise à jour sans nouvel APK.

## Procédure de publication

1. Contrôles locaux : `npm run build && npx tsc --noEmit && npm run lint`.
2. Si la base change : écrire un **nouveau** fichier `supabase/migrations/AAAAMMJJHHMMSS_description.sql`
   (ne jamais modifier un fichier déjà appliqué), l'appliquer au projet Supabase (SQL Editor, Supabase CLI
   `supabase db push`, ou outil MCP `apply_migration`), puis vérifier les conseillers de sécurité Supabase.
   Appliquer la migration **avant** de pousser le code qui en dépend.
3. `git commit` puis `git push origin claude/bold-feynman-7vi71m`.
4. Suivre le déploiement dans Vercel (ou `list_deployments`). Il doit passer à « Ready ».
5. Vérifier : `https://family-barry-kohl.vercel.app/api/version` renvoie le nouveau commit ; ouvrir l'accueil,
   la connexion, une page membre ; aucune erreur dans la console. Les appareils ouverts affichent « Nouvelle version
   disponible ».
6. Retour arrière : Vercel → Deployments → déploiement précédent → « Promote to Production » (ou `git revert` + push).

## Variables d'environnement

Vercel → Project → Settings → Environment Variables. Après tout changement : **Redeploy**.
Les variables marquées « sensible » ne sont plus lisibles une fois enregistrées : en garder une copie dans le
gestionnaire de mots de passe. Liste : `SERVICES.md`.

## Publier l'APK Android

Voir `ANDROID.md` § « Publier une nouvelle version ». L'APK est un fichier statique (`public/android/`) déployé
avec le site.

## Règles établies

- Pousser en production seulement quand les contrôles sont verts et les tests réels effectués.
- Aucun abonnement payant, aucune activation de facturation sans autorisation explicite du propriétaire.
- Ne jamais pousser de secret ; ne pas ouvrir de pull request sans demande.
