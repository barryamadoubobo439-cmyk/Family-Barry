#!/usr/bin/env bash
# Archive complète du code source et de la documentation de Family Barry, à partir de Git
# (uniquement les fichiers versionnés : aucun secret, aucune donnée de membre, pas de node_modules).
#
# Usage : ./scripts/sauvegarde/archive-code.sh [dossier_de_sortie]
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
OUT="${1:-$ROOT/sauvegardes}"
mkdir -p "$OUT"
COMMIT="$(git rev-parse --short HEAD)"
STAMP="$(date -u +%Y%m%d)"
NAME="family-barry-code-$STAMP-$COMMIT"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Attention : des modifications non commitées ne seront PAS dans l'archive." >&2
fi

# Contrôle : aucun fichier sensible versionné
if git ls-files | grep -E '(^|/)\.env($|\.local|\.production)|keystore\.properties$|\.jks$|\.keystore$|google-services\.json$|service-account.*\.json$' ; then
  echo "ERREUR : un fichier sensible est versionné (ci-dessus). Archive annulée." >&2
  exit 1
fi

git archive --format=tar.gz --prefix="$NAME/" -o "$OUT/$NAME.tar.gz" HEAD
( cd "$OUT" && sha256sum "$NAME.tar.gz" > "$NAME.tar.gz.sha256" )
echo "Archive : $OUT/$NAME.tar.gz"
echo "Fichiers : $(tar -tzf "$OUT/$NAME.tar.gz" | grep -vc '/$')"
cat "$OUT/$NAME.tar.gz.sha256"
