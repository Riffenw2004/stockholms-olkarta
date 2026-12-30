# Stockholms ölkarta

Interaktiv barkarta med ölpriser, GPS och användarrapporter. Inga npm-beroenden, inga API-nycklar.

    npm start        # http://localhost:3000  (Node 22.5+)
    npm test

KEEPER har flyttat till [Riffenw2004/keeper](https://github.com/Riffenw2004/keeper). Mappen `keeper/` är en äldre kopia som inte uppdateras.

## Lägg ut på nätet
GPS i mobilen kräver **https**. Kör `Dockerfile` hos valfri värd (Fly.io, Render, Railway, egen server) med en permanent volym på `/data`, där SQLite-databasen ligger. För Render finns `render.yaml` färdig (New > Blueprint). Sätt `TRUST_PROXY=1` om appen står bakom värdens proxy, annars räknas alla besökare som samma IP i spärren (30 rapporter i timmen). I mobilen: "Lägg till på hemskärmen".

## GitHub Pages
Sidan ligger i grenen `gh-pages`, byggd med `sh tools/build_pages.sh <målmapp>`. Där finns ingen server. Prisförslag går i stället så här:

1. Besökaren skickar ett förslag. Det mejlas till ägaren via Web3Forms. Nyckeln står i `tools/build_pages.sh`.
2. Ägaren öppnar länken i mejlet, granskar och godkänner genom att skapa ett GitHub-ärende med rubriken `Ölpris: <id> <pris> kr <cl> cl`.
3. Sidan läser öppna ärenden skapade av ägarkontot och visar priset som "Granskat pris". Ärenden från andra konton ignoreras. Stäng ärendet för att ta bort priset.

Åldersgränser med källa ligger i `tools/build_ages.py`. Kör den efter `build_bars.py`.

## Struktur
| Del | Fil |
|---|---|
| Vyer och händelser | `public/js/app.js` |
| Karta | `public/js/map.js` |
| Prislogik (verifiering, sortering, avstånd) | `public/js/pricing.js` |
| Datalager (egen server eller claude.ai) | `public/js/store.js` |
| API + SQLite | `server/server.mjs` |

## Lägga till barer
Lägg en rad i `tools/curated.txt` (`namn;del av adressen;typ;kändisnivå 1-3;beskrivning`) och kör `tools/build_bars.py`. Adress, läge och länkar hämtas från Overture Maps, som laddas ner som parquet för rutan 17.94,59.285–18.16,59.375 (tema places, divisions). Du kan också redigera `public/data/bars.json` direkt. Starta om servern så synkas databasen; rapporter behålls.

Priser med källa ligger i `tools/build_prices.py`. `tools/lookup_prices.py` läser aktuella priser för barerna i listan på vadkostarolen.se (en sida i taget, robots.txt tillåter det); ta bort `tools/looked_up.json` för att läsa om. Det är någon annans databas: be om lov innan du använder den kommersiellt eller i större skala. Öppettider fylls på av `tools/enrich_hours.py`.

## Prisregler
- **Verifierat**: minst 3 användare, samma pris och storlek, senaste 90 dagarna.
- **Användarrapporterat**: färre än så. **Extern uppgift**: länkad webbkälla, aldrig "verifierad".
- En användare har en aktuell åsikt per bar. Nyare rapporter väger tyngre (halveringstid 45 dagar). Två "stämmer inte" tar bort ett obekräftat externt pris.
- Anonyma användare identifieras med en kaka. Det räcker för en första version, men den som vill fuska kan rensa kakor. Lägg till inloggning vid större spridning.

## Licenser
Kartdata © OpenStreetMaps bidragsgivare (ODbL) och Overture Maps (CDLA Permissive 2.0 / ODbL). MapLibre GL JS: BSD-3. Familjen Grotesk: OFL.
