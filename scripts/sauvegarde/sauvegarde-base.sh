#!/usr/bin/env bash
# Sauvegarde de la base Supabase de Family Barry (rôles, schéma, données) puis chiffrement.
#
# Usage :
#   export SUPABASE_DB_URL='postgresql://postgres.<ref>:<MOT_DE_PASSE>@<hôte>:5432/postgres'
#   ./scripts/sauvegarde/sauvegarde-base.sh [dossier_de_sortie]
#
# - SUPABASE_DB_URL : tableau de bord Supabase > Connect > « Session pooler » (mot de passe de la base).
#   Ne JAMAIS l'écrire dans un fichier du dépôt.
# - Méthode 1 (recommandée par Supabase) : Supabase CLI « db dump » (nécessite Docker).
# - Méthode 2 (sans Docker) : pg_dump version 17 ou plus (la base est en Postgres 17).
# - Le résultat contient des DONNÉES PRIVÉES : il est chiffré (age ou gpg) et ne doit jamais aller sur GitHub.
set -euo pipefail

: "${SUPABASE_DB_URL:?Définissez SUPABASE_DB_URL (voir en-tête du script)}"
OUT_ROOT="${1:-$HOME/sauvegardes-family-barry}"
STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
DIR="$OUT_ROOT/base-$STAMP"
mkdir -p "$DIR"
chmod 700 "$OUT_ROOT" "$DIR"
umask 077

if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  echo "→ Supabase CLI (Docker)"
  npx --yes supabase db dump --db-url "$SUPABASE_DB_URL" -f "$DIR/roles.sql" --role-only
  npx --yes supabase db dump --db-url "$SUPABASE_DB_URL" -f "$DIR/schema.sql"
  npx --yes supabase db dump --db-url "$SUPABASE_DB_URL" -f "$DIR/data.sql" --use-copy --data-only
else
  echo "→ pg_dump (sans Docker)"
  ver="$(pg_dump --version | grep -oE '[0-9]+' | head -1)"
  if [ "${ver:-0}" -lt 17 ]; then
    echo "pg_dump $ver trop ancien : installez PostgreSQL 17 (client) ou utilisez Docker." >&2
    exit 1
  fi
  pg_dump "$SUPABASE_DB_URL" --schema-only --no-owner --no-privileges \
    --schema=public --schema=private -f "$DIR/schema.sql"
  pg_dump "$SUPABASE_DB_URL" --data-only --no-owner \
    --schema=public --schema=auth --schema=storage \
    --exclude-table-data='storage.migrations' --exclude-table-data='auth.schema_migrations' \
    -f "$DIR/data.sql"
fi

# Liste des fichiers pour contrôle (tailles et empreintes)
( cd "$DIR" && sha256sum ./*.sql > SHA256SUMS && ls -l )

ARCHIVE="$OUT_ROOT/family-barry-base-$STAMP.tar.gz"
tar -C "$OUT_ROOT" -czf "$ARCHIVE" "base-$STAMP"

if [ -n "${AGE_RECIPIENT:-}" ] && command -v age >/dev/null 2>&1; then
  age -r "$AGE_RECIPIENT" -o "$ARCHIVE.age" "$ARCHIVE"
  ENC="$ARCHIVE.age"
elif command -v gpg >/dev/null 2>&1; then
  echo "→ Chiffrement gpg (une phrase secrète va être demandée : rangez-la dans votre gestionnaire de mots de passe)"
  gpg --symmetric --cipher-algo AES256 -o "$ARCHIVE.gpg" "$ARCHIVE"
  ENC="$ARCHIVE.gpg"
else
  echo "Aucun outil de chiffrement (age ou gpg) : archive NON chiffrée laissée dans $ARCHIVE" >&2
  exit 1
fi

rm -rf "$DIR" "$ARCHIVE"
echo "Sauvegarde chiffrée : $ENC"
echo "Copiez-la hors de cet ordinateur (clé USB chiffrée, stockage privé). Jamais sur GitHub."
