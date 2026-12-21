#!/bin/sh
# Met en ligne : numéro de version (pour la mise à jour automatique des téléphones), commit, push main et gh-pages.
set -e
cd "$(dirname "$0")"
V=$(date -u +%Y%m%d%H%M%S)
sed -i "s/var APP_VERSION='[^']*'/var APP_VERSION='$V'/" index.html
sed -i "s/\(config\.js\|store\.js\)?v=[0-9A-Za-z]*/\1?v=$V/g" index.html
echo "$V" > version.txt
git add -A
git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit -q -m "${1:-Mise à jour}

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JkxYWgoCeuq9zVoZuAwCgz"
git push -q origin main
git push -q origin main:gh-pages
echo "publié $V"
