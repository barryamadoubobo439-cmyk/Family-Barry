# Déploiement de Family Barry sur Vercel

Ce dépôt contient la configuration de déploiement uniquement. Le code de l'application viendra plus tard.

## Fichiers en place

| Fichier | Rôle |
|---|---|
| `vercel.json` | Région `cdg1` (Paris), URL propres, en-têtes de sécurité, déploiement auto de `main`. Le framework sera détecté automatiquement par Vercel. |
| `.gitignore` | Exclut `node_modules`, les builds, le dossier `.vercel` et les fichiers `.env`. |
| `.env.example` | Modèle des variables d'environnement (aucun secret). |

## Étapes côté Vercel (à faire une seule fois)

1. **Autoriser l'application GitHub de Vercel sur le dépôt**
   GitHub > Settings > Applications > Installed GitHub Apps > **Vercel** > Configure >
   *Repository access* : ajouter `Family-Barry` (ou « All repositories »).
2. **Importer le projet**
   vercel.com > Add New… > Project > choisir `Family-Barry` > Import.
   Laisser « Framework Preset » sur la détection automatique.
3. **Variables d'environnement**
   Project > Settings > Environment Variables : y reporter les clés listées dans `.env.example`
   (Production / Preview / Development).
4. **Branche de production** : `main` (Project > Settings > Git).
   Chaque autre branche ou pull request obtient une URL de prévisualisation.

> Tant que le dépôt ne contient pas d'application, ne lancez pas de déploiement :
> il échouerait ou publierait une page vide.

## Domaine personnalisé (optionnel)

Project > Settings > Domains > ajouter le domaine, puis créer chez le registraire
l'enregistrement DNS indiqué par Vercel (`A 76.76.21.21` ou `CNAME cname.vercel-dns.com`).
