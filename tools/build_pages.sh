#!/bin/sh
# Bygger den statiska versionen för GitHub Pages: sh tools/build_pages.sh <målmapp>
set -e
RELAY=""  # webbappens adress från relay/Code.gs (https://script.google.com/macros/s/.../exec)
cd "$(dirname "$0")/.."; mkdir -p "$1"; cp -R public/. "$1"/; touch "$1/.nojekyll"
sed -i "s|<meta charset=\"utf-8\">|<meta charset=\"utf-8\">\n<meta name=\"storage\" content=\"review\" data-repo=\"Riffenw2004/stockholms-olkarta\" data-relay=\"$RELAY\">|; /claude:search/d" "$1/index.html"
# Den tidigare delade githack-länken skickas vidare hit
sed -i "s|<title>|<script>if (location.hostname.endsWith('githack.com')) location.replace('https://riffenw2004.github.io/stockholms-olkarta/' + location.hash)</script>\n<title>|" "$1/index.html"
