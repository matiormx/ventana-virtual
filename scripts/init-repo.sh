#!/usr/bin/env bash
# Uso: scripts/init-repo.sh [nombre-repo]   (requiere git y GitHub CLI con "gh auth login")
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="${1:-ventana-virtual}"
[ -d .git ] || git init -b main
git add -A
git update-index --chmod=+x android-tv/gradlew scripts/init-repo.sh
git diff --cached --quiet || git commit -m "Ventana Virtual: versión inicial"
if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin main
else
  gh repo create "$NAME" --private --source=. --remote=origin --push
fi
