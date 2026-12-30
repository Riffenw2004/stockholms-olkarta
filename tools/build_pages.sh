#!/bin/sh
# Bygger den statiska versionen för GitHub Pages: sh tools/build_pages.sh <målmapp>
set -e
cd "$(dirname "$0")/.."; mkdir -p "$1"; cp -R public/. "$1"/; touch "$1/.nojekyll"
sed -i 's|<meta charset="utf-8">|<meta charset="utf-8">\n<meta name="storage" content="review" data-repo="Riffenw2004/stockholms-olkarta" data-topic="olkartan-sthlm-zb33C7Ia69">|; /claude:search/d' "$1/index.html"
