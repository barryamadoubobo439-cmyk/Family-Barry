# Sauvegarde et restauration intégrale

Family Barry se compose de 5 éléments à sauvegarder séparément :

| # | Élément | Où | Méthode de sauvegarde | Contient des données privées ? |
|---|---|---|---|---|
| 1 | Code + documentation | GitHub (+ archive) | `git` / `scripts/sauvegarde/archive-code.sh` | non |
| 2 | Base de données (comptes, familles, messages, finances…) | Supabase | `scripts/sauvegarde/sauvegarde-base.sh` (chiffré) | **oui** |
| 3 | Fichiers (vocaux, photos, avatars) | Supabase Storage | `scripts/sauvegarde/sauvegarde-fichiers.mjs` | **oui** |
| 4 | Secrets (variables, clés) | Vercel, Vault Supabase, `.env.local` | gestionnaire de mots de passe (voir `SECURITE.md`) | secrets |
| 5 | Clé de signature Android | conteneur de développement | gestionnaire de mots de passe + clé USB chiffrée (voir `ANDROID.md`) | secret |

Rythme conseillé : code à chaque modification (GitHub) ; base et fichiers **chaque semaine** et avant toute
migration importante ; secrets et clé Android **dès maintenant**, puis à chaque changement.

## 1. Sauvegarder

### Code
Le dépôt GitHub est la sauvegarde de référence. Archive autonome :
```bash
./scripts/sauvegarde/archive-code.sh            # → sauvegardes/family-barry-code-AAAAMMJJ-<commit>.tar.gz (+ .sha256)
./scripts/sauvegarde/verifier-secrets.sh        # contrôle : aucun secret dans le code ni l'historique
```
Le dossier `sauvegardes/` est ignoré par Git.

### Base de données (offre gratuite : aucune sauvegarde automatique)
```bash
export SUPABASE_DB_URL='postgresql://postgres.aarydttyaqyctwxrrsoj:<MOT_DE_PASSE_BASE>@<hôte du pooler>:5432/postgres'
./scripts/sauvegarde/sauvegarde-base.sh         # → ~/sauvegardes-family-barry/family-barry-base-<date>.tar.gz.gpg
```
- Chaîne de connexion : tableau de bord Supabase → **Connect** → Session pooler. Le mot de passe de la base se
  réinitialise dans Project Settings → Database si vous ne l'avez plus (sans effet sur l'application, qui n'utilise
  pas ce mot de passe).
- Nécessite Docker (Supabase CLI) ou `pg_dump` 17+.
- Produit `roles.sql`, `schema.sql`, `data.sql` (y compris `auth.users` : comptes et mots de passe hachés),
  chiffrés par gpg (phrase secrète demandée) ou par age (`AGE_RECIPIENT=age1…`).
- Avec l'offre Pro, des sauvegardes quotidiennes automatiques existent (7 jours) en plus.

### Fichiers des membres
```bash
NEXT_PUBLIC_SUPABASE_URL=https://aarydttyaqyctwxrrsoj.supabase.co \
SUPABASE_SECRET_KEY='<clé secrète Supabase>' \
node scripts/sauvegarde/sauvegarde-fichiers.mjs   # → ~/sauvegardes-family-barry/fichiers-<date>/ + manifest.json
tar -czf - ~/sauvegardes-family-barry/fichiers-<date> | gpg --symmetric --cipher-algo AES256 > fichiers-<date>.tar.gz.gpg
```
Lecture seule côté Supabase. À lancer depuis la racine du dépôt après `npm ci`.

### Où ranger les sauvegardes
Deux copies minimum, chiffrées, hors du dépôt : par exemple une clé USB chiffrée et un stockage en ligne privé.
**Jamais sur GitHub** (dépôt public). Tester une restauration au moins une fois par trimestre.

## 2. Restaurer

### Cas A — Le site est cassé, Supabase est intact
1. Vercel → Deployments → choisir le dernier déploiement sain → **Promote to Production**.
2. Ou corriger le code et repousser sur `claude/bold-feynman-7vi71m`.

### Cas B — Projet Vercel perdu
1. Vercel → Add New → Project → importer `Family-Barry`, branche de production `claude/bold-feynman-7vi71m`,
   framework Next.js (commandes par défaut), région `cdg1` (déjà dans `vercel.json`).
2. Recréer les variables (liste : `SERVICES.md`) depuis le gestionnaire de mots de passe. Valeurs perdues :
   - `CLOUDFLARE_TURN_KEY_*` : créer une nouvelle clé TURN chez Cloudflare ;
   - `VAPID_*` : nouvelle paire `npx web-push generate-vapid-keys` (chaque appareil réactive les notifications) ;
   - `SECURITY_ALERT_SECRET` : nouvelle valeur aléatoire (`openssl rand -hex 32`) **et** mise à jour du coffre :
     `select vault.update_secret((select id from vault.secrets where name = 'security_alert_secret'), '<nouvelle valeur>');`
3. Déployer. Si l'adresse change : mettre à jour Supabase → Authentication → URL Configuration, et
   `mobile/capacitor.config.json` (`server.url`, `allowNavigation`) + nouvel APK, et `VAPID_SUBJECT`.

### Cas C — Projet Supabase perdu ou à reconstruire
1. Créer un nouveau projet Supabase (région eu-west-1 conseillée), noter URL et clé publishable.
2. **Structure seule** (base vide) : appliquer dans l'ordre les 15 fichiers `supabase/migrations/*.sql`
   (SQL Editor, ou `supabase link` puis `supabase db push`).
   **Structure + données** (depuis une sauvegarde) : déchiffrer, puis
   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' --file data.sql \
     --dbname "<chaîne de connexion du nouveau projet>"
   ```
   (si la sauvegarde a été faite avec la méthode pg_dump, appliquer d'abord les migrations du dépôt puis seulement
   `data.sql`). Voir le guide Supabase « Backup and Restore using the CLI ».
3. Recréer à la main : extensions (`pgcrypto`, `pg_net`, `supabase_vault`), secret Vault `security_alert_secret`,
   espaces Storage s'ils manquent (`voice-messages` 10 Mo, `message-photos` 8 Mo, `message-files` 20 Mo, `avatars` 2 Mo, privés — voir
   `DATABASE.md`), Authentication (URL, e-mail, MFA TOTP), Realtime.
4. Restaurer les fichiers : téléverser le dossier de sauvegarde dans les mêmes espaces et chemins (script inverse à
   écrire à ce moment-là avec `supabase.storage.from(bucket).upload(path, file)` et la clé secrète).
5. Mettre à jour Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`)
   et redéployer. Les utilisateurs devront se reconnecter.
6. Vérifier que le fondateur est bien `platform_founder` (restauré avec les données ; sinon, insérer sa ligne depuis
   le SQL Editor) et lancer les conseillers de sécurité et de performance Supabase.

### Cas D — Compte fondateur sans aucun moyen de double authentification
Voir `docs/FONDATEUR.md` : `select private.emergency_reset_mfa('adresse@email');` depuis le SQL Editor uniquement.

### Cas E — Clé Android perdue
Impossible à régénérer. Changer `applicationId` n'est pas nécessaire : créer une nouvelle clé, compiler, et demander
à chaque membre de **désinstaller** l'ancienne application puis d'installer la nouvelle.

## 3. Reprise du développement avec Claude Code

Donner à la nouvelle conversation le fichier `DOCUMENTATION/CONTEXTE_CLAUDE.md` (voir ce fichier).
