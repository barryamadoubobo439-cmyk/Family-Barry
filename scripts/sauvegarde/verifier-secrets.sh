#!/usr/bin/env bash
# Recherche de secrets dans les fichiers versionnés et dans tout l'historique Git.
# Usage : ./scripts/sauvegarde/verifier-secrets.sh
# Code de sortie 1 si un motif suspect est trouvé.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

PATTERN='sb_secret_[A-Za-z0-9_-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-ant-[A-Za-z0-9_-]{10,}|"private_key"[[:space:]]*:|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|(storePassword|keyPassword)=[^[:space:]<]+|(VAPID_PRIVATE_KEY|CLOUDFLARE_TURN_KEY_API_TOKEN|SECURITY_ALERT_SECRET|SUPABASE_SECRET_KEY|ANTHROPIC_API_KEY|CRON_SECRET|FIREBASE_SERVICE_ACCOUNT)=[A-Za-z0-9_+/{-]{8,}'

# Exemples documentés connus (pas des secrets) : ignorés.
ALLOW='=sb_secret_\.\.\.'

found=0
echo "== Fichiers versionnés (HEAD) =="
if git grep -nIE "$PATTERN" -- . ':!scripts/sauvegarde/verifier-secrets.sh' ':!package-lock.json' ':!mobile/package-lock.json' \
   | grep -vE "$ALLOW"; then found=1; fi

echo "== Historique complet =="
if git log --all -p --no-color -- . ':!package-lock.json' ':!mobile/package-lock.json' ':!scripts/sauvegarde/verifier-secrets.sh' \
   | grep -nE "^\+.*($PATTERN)" | grep -vE "$ALLOW"; then found=1; fi

echo "== Fichiers sensibles jamais commités ? =="
if git log --all --name-only --format= | sort -u | grep -E '(^|/)\.env($|\.local)|keystore\.properties$|\.jks$|google-services\.json$'; then found=1; fi

if [ "$found" = 1 ]; then echo "⚠ Motifs suspects trouvés (voir ci-dessus)."; exit 1; fi
echo "✓ Aucun secret détecté."
