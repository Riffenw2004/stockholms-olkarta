#!/bin/sh
# Bygger den statiska versionen för GitHub Pages: sh tools/build_pages.sh <målmapp>
set -e
KEY="793d126e-f55d-4650-bbf0-c4dc11d66a08"  # nyckel från web3forms.com. Den är gjord för att synas offentligt.
cd "$(dirname "$0")/.."; mkdir -p "$1"; cp -R public/. "$1"/; touch "$1/.nojekyll"
sed -i "s|<meta charset=\"utf-8\">|<meta charset=\"utf-8\">\n<meta name=\"storage\" content=\"review\" data-repo=\"Riffenw2004/stockholms-olkarta\" data-key=\"$KEY\">|; /claude:search/d" "$1/index.html"
# Den tidigare delade githack-länken skickas vidare hit
sed -i "s|<title>|<script>if (location.hostname.endsWith('githack.com')) location.replace('https://riffenw2004.github.io/stockholms-olkarta/' + location.hash)</script>\n<title>|" "$1/index.html"
